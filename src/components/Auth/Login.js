import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigate, Link } from 'react-router-dom';
import './Login.css';

const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [selectedRole, setSelectedRole] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // ✅ Updated (added resetPassword)
  const { login, resetPassword } = useAuth();
  const navigate = useNavigate();

  // ---------------- LOGIN ----------------
  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!selectedRole) {
      setError('Please select your role');
      return;
    }

    try {
      setError('');
      setLoading(true);

      const { role } = await login(email, password);

      // ✅ Handle missing role
      if (!role) {
        setError("User role not found. Please contact admin.");
        setLoading(false);
        return;
      }

      console.log('Login successful, role:', role);

      // ✅ Auto redirect based on role
      if (role !== selectedRole) {
        console.log("Redirecting to correct role:", role);
      }

      navigate(`/${role}-dashboard`, { replace: true });

    } catch (err) {
      setError('Failed to log in. Please check your credentials.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // ---------------- RESET PASSWORD ----------------
  const handleReset = async () => {
    if (!email) {
      setError("Please enter your email first");
      return;
    }

    try {
      setError('');
      await resetPassword(email);
      alert("✅ Password reset email sent. Check your inbox.");
    } catch (err) {
      console.error(err);

      if (err.code === "auth/user-not-found") {
        setError("No account found with this email");
      } else if (err.code === "auth/invalid-email") {
        setError("Invalid email format");
      } else {
        setError("Failed to send reset email");
      }
    }
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <div className="login-header">
          <h1>Smart Patient Health Monitoring System</h1>
          <p>Secure Login Portal</p>
        </div>

        {error && <div className="error-message">{error}</div>}

        <form onSubmit={handleSubmit} className="login-form">

          {/* ROLE */}
          <div className="form-group">
            <label htmlFor="role">Select Role</label>
            <select
              id="role"
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value)}
              required
              disabled={loading}
              className="role-select"
            >
              <option value="">-- Choose Your Role --</option>
              <option value="patient">Patient</option>
              <option value="doctor">Doctor</option>
              <option value="admin">Admin</option>
            </select>
          </div>

          {/* EMAIL */}
          <div className="form-group">
            <label htmlFor="email">Email</label>
            <input
              type="email"
              id="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              required
              disabled={loading}
            />
          </div>

          {/* PASSWORD */}
          <div className="form-group">
            <label htmlFor="password">Password</label>
            <input
              type="password"
              id="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              required
              disabled={loading}
            />
          </div>

          {/* 🔑 FORGOT PASSWORD */}
          <div style={{ textAlign: "right", marginTop: "8px" }}>
            <button
              type="button"
              onClick={handleReset}
              className="link-btn"
              disabled={loading}
            >
              Forgot Password?
            </button>
          </div>

          {/* LOGIN BUTTON */}
          <button type="submit" disabled={loading} className="login-button">
            {loading ? 'Logging in...' : 'Login'}
          </button>
        </form>

        {/* REGISTER */}
        <div className="register-section">
          <p>
            Don't have an account?{" "}
            <Link to="/register" className="register-link">
              Register here
            </Link>
          </p>
        </div>

        {/* ROLE INFO */}
        <div className="role-info">
          <p>Access Roles: Doctor | Patient | Admin</p>
        </div>
      </div>
    </div>
  );
};

export default Login;