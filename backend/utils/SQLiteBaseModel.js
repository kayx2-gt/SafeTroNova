const { getDB } = require('../config/sqliteDB');

class SQLiteQuery {
    constructor(model, execFn) {
        this.model = model;
        this.execFn = execFn;
        this.options = {
            select: null,
            populate: [],
            sort: null,
            limit: null,
            lean: false
        };
    }

    select(fields) {
        this.options.select = fields;
        return this;
    }

    populate(path) {
        if (Array.isArray(path)) {
            this.options.populate.push(...path);
        } else {
            this.options.populate.push(path);
        }
        return this;
    }

    sort(sortOptions) {
        this.options.sort = sortOptions;
        return this;
    }

    limit(n) {
        this.options.limit = n;
        return this;
    }

    lean(isLean = true) {
        this.options.lean = isLean;
        return this;
    }

    // This makes the object "thenable", so it can be awaited
    async then(resolve, reject) {
        try {
            const result = await this.execFn(this.options);
            resolve(result);
        } catch (err) {
            if (reject) reject(err);
            else throw err;
        }
    }

    // For compatibility with some older Mongoose patterns
    async exec() {
        return this;
    }
}

class SQLiteBaseModel {
    constructor(tableName, schema, db) {
        this.tableName = tableName;
        this.schema = schema;
        this.db = db || getDB();
    }

    _getSelectClause(select) {
        if (!select || typeof select !== 'string') return '*';
        const parts = select.split(/\s+/).filter(Boolean);
        const include = parts.filter(p => !p.startsWith('-'));
        const exclude = parts.filter(p => p.startsWith('-')).map(p => p.substring(1));

        if (include.length > 0) {
            // If explicit includes, only those + _id
            return ['_id', ...include].join(', ');
        } else if (exclude.length > 0) {
            // If explicit excludes, all schema fields minus excludes
            const schemaKeys = Object.keys(this.schema);
            const allFields = ['_id', ...schemaKeys, 'createdAt', 'updatedAt'];
            const filtered = allFields.filter(f => !exclude.includes(f));
            return filtered.join(', ');
        }
        return '*';
    }

    // Mimic ObjectId by using strings or translating to IDs
    _toMongo(row, options = {}) {
        if (!row) return null;
        const item = { ...row };
        item._id = row._id; // Keep as string

        // Parse JSON fields
        Object.keys(this.schema).forEach(key => {
            if ((this.schema[key].type === Object || Array.isArray(this.schema[key].type) || typeof this.schema[key].type === 'object') && item[key]) {
                try {
                    if (typeof item[key] === 'string') {
                        item[key] = JSON.parse(item[key]);
                    }
                } catch (e) {
                    // Leave as is if fail
                }
            }
        });

        if (options.lean) return item;

        // Add Mongoose-like methods to the instance
        const self = this;
        item.save = async () => {
            const keys = Object.keys(this.schema).filter(k => k !== '_id');
            const values = keys.map(k => {
                const val = item[k];
                if (typeof val === 'object' && val !== null) return JSON.stringify(val);
                if (typeof val === 'boolean') return val ? 1 : 0;
                return val;
            });

            const setClause = keys.map(k => `${k} = ?`).join(', ');
            this.db.prepare(`UPDATE ${this.tableName} SET ${setClause}, updatedAt = CURRENT_TIMESTAMP WHERE _id = ?`).run(...values, item._id);
            return item;
        };

        // Chainable dummies for single instances if already fetched
        item.select = function () { return this; };
        item.populate = async function (path) { return await self._populate ? self._populate(this, path) : this; };
        item.lean = function () { return this; };
        item.sort = function () { return this; };
        item.limit = function () { return this; };

        return item;
    }

    find(query = {}) {
        const self = this;
        return new SQLiteQuery(this, async (options) => {
            const selectClause = self._getSelectClause(options.select);

            let sql = `SELECT ${selectClause} FROM ${self.tableName}`;
            const params = [];
            const conditions = [];

            Object.keys(query).forEach(key => {
                const val = query[key];
                if (typeof val === 'object' && val !== null && val.$ne !== undefined) {
                    if (val.$ne === null) {
                        conditions.push(`${key} IS NOT NULL`);
                    } else {
                        conditions.push(`${key} != ?`);
                        params.push(typeof val.$ne === 'boolean' ? (val.$ne ? 1 : 0) : val.$ne);
                    }
                } else if (val instanceof RegExp) {
                    conditions.push(`${key} LIKE ?`);
                    params.push(`%${val.source.replace('^', '').replace('$', '')}%`);
                } else {
                    if (typeof val === 'string') {
                        conditions.push(`${key} = ? COLLATE NOCASE`);
                    } else {
                        conditions.push(`${key} = ?`);
                    }
                    params.push(typeof val === 'boolean' ? (val ? 1 : 0) : val);
                }
            });

            if (conditions.length > 0) {
                sql += ` WHERE ${conditions.join(' AND ')}`;
            }

            if (options.sort) {
                sql += ` ORDER BY createdAt DESC`;
            }

            if (options.limit) {
                sql += ` LIMIT ${options.limit}`;
            }

            try {
                const rows = self.db.prepare(sql).all(...params);
                let results = rows.map(r => self._toMongo(r, options));

                if (options.populate && options.populate.length > 0 && self._populate) {
                    results = await self._populate(results, options.populate);
                }
                return results;
            } catch (err) {
                console.error(`[SQLite Error] SQL: ${sql} | Params: ${JSON.stringify(params)}`);
                throw err;
            }
        });
    }

    findOne(query) {
        const self = this;
        return new SQLiteQuery(this, async (options) => {
            const q = self.find(query).limit(1).lean(options.lean).select(options.select);
            if (options.populate && options.populate.length > 0) {
                q.populate(options.populate);
            }
            const results = await q;
            return results.length > 0 ? results[0] : null;
        });
    }

    findById(id) {
        const self = this;
        return new SQLiteQuery(this, async (options) => {
            const selectClause = self._getSelectClause(options.select);
            const row = self.db.prepare(`SELECT ${selectClause} FROM ${self.tableName} WHERE _id = ?`).get(id);
            let result = self._toMongo(row, options);

            if (result && options.populate && options.populate.length > 0 && self._populate) {
                result = await self._populate(result, options.populate);
            }

            return result;
        });
    }

    async findByIdAndUpdate(id, update, options) {
        const actualUpdate = update.$set || update;
        const keys = Object.keys(actualUpdate).filter(k => !k.startsWith('$'));
        const values = keys.map(k => {
            const val = actualUpdate[k];
            if (typeof val === 'object' && val !== null) return JSON.stringify(val);
            if (typeof val === 'boolean') return val ? 1 : 0;
            return val;
        });

        if (keys.length === 0) return this.findById(id);

        const setClause = keys.map(k => `${k} = ?`).join(', ');
        this.db.prepare(`UPDATE ${this.tableName} SET ${setClause}, updatedAt = CURRENT_TIMESTAMP WHERE _id = ?`).run(...values, id);
        return this.findById(id);
    }

    async create(data) {
        const _id = data._id || Math.random().toString(36).substring(2, 15);
        const keys = ['_id', ...Object.keys(this.schema)];
        const placeholders = keys.map(() => '?').join(', ');
        const values = keys.map(k => {
            if (k === '_id') return _id;
            let val = data[k];

            // Handle defaults if value is undefined
            if (val === undefined && this.schema[k] && this.schema[k].default !== undefined) {
                val = typeof this.schema[k].default === 'function' ? this.schema[k].default() : this.schema[k].default;
            }

            // Stringify objects for SQLite
            if (typeof val === 'object' && val !== null) return JSON.stringify(val);
            if (typeof val === 'boolean') return val ? 1 : 0;
            return val !== undefined ? val : null;
        });

        const sql = `INSERT INTO ${this.tableName} (${keys.join(', ')}) VALUES (${placeholders})`;
        this.db.prepare(sql).run(...values);
        return this.findById(_id);
    }

    async countDocuments(query = {}) {
        const result = await this.find(query);
        return result.length;
    }

    async deleteMany(query = {}) {
        this.db.prepare(`DELETE FROM ${this.tableName}`).run();
    }
}

module.exports = SQLiteBaseModel;
