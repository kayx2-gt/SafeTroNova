import { useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import Background from '../assets/BackGround.png';
import TwoLog from '../assets/Logo1.png';

const Login = () => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    try {
      const payload = {};
      if (/^[A-Z0-9]{7}$/i.test(identifier.trim())) {
        payload.userCode = identifier.trim().toUpperCase();
      } else {
        payload.fullName = identifier.trim();
      }
      payload.password = password;
      const { data } = await axios.post('http://localhost:5000/api/users/login', payload);

      if (data.role === 'Admin') {
        localStorage.setItem('userInfo', JSON.stringify(data));
        navigate('/users');
      } else {
        setError('Not authorized. Only Admins can access this panel.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed');
    }
  };

  return (
    <div
      className="flex items-center justify-center min-h-screen"
      style={{
        backgroundColor: '#ffffff',
        backgroundImage: `url(${Background})`,
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'center',
        backgroundSize: 'cover',
      }}
    >
      <div className="w-[520px] p-8 bg-white rounded-2xl shadow-lg">
        <h2 className="text-2xl font-extrabold mb-4">ADMIN LOGIN</h2>
        {error && <p className="text-red-500 mb-4 bg-red-50 p-3 rounded-xl border border-red-100 text-xs font-bold uppercase tracking-widest">{error}</p>}
        <form onSubmit={handleLogin}>
          <div className="mb-3">
            <label className="block text-xs font-black text-gray-400 uppercase tracking-widest ml-1 mb-1">Admin ID</label>
            <input
              type="text"
              className="w-full px-4 py-2 rounded-full bg-gray-100 shadow-inner focus:outline-none focus:ring-2 focus:ring-[#2f4863]/50"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              required
            />
          </div>
          <div className="mb-5">
            <label className="block text-xs font-black text-gray-400 uppercase tracking-widest ml-1 mb-1">Password</label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                className="w-full px-4 py-2 rounded-full bg-gray-100 shadow-inner focus:outline-none focus:ring-2 focus:ring-[#2f4863]/50"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#2f4863] transition-colors"
                title={showPassword ? "Hide Password" : "Show Password"}
              >
                {showPassword ? (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                )}
              </button>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <img src={TwoLog} alt="" className="w-12 h-auto" />
            <span className="w-2 h-2 bg-red-600 rounded-full"></span>
            <button
              type="submit"
              className="flex-1 px-6 py-3 rounded-2xl bg-[#2f4863] text-white font-extrabold cursor-pointer hover:bg-red-600 transition-colors"
            >
              LOGIN
            </button>
          </div>
        </form>
        <div className="mt-6 text-center">
          <p className="text-sm font-bold text-gray-500">
            Don't have an account?{' '}
            <button
              onClick={() => navigate('/register')}
              className="text-[#2f4863] hover:text-red-600 underline transition-colors"
            >
              Register here
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};

export default Login;
