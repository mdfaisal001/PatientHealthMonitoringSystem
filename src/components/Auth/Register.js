import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { auth, firestore } from '../../config/firebase';
import { createUserWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';

const Register = () => {
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
    specialization: '',
    department: '',
    role: '',
    age: '',
    agreeToTerms: false
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const navigate = useNavigate();

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  };

  const validateForm = () => {
    if (!formData.fullName.trim()) { setError('Please enter your full name'); return false; }
    if (!formData.email.trim()) { setError('Please enter your email'); return false; }
    if (!formData.role) { setError('Please select your role'); return false; }
    if (formData.role === 'patient' && !formData.age) { setError('Please enter your age'); return false; }
    if (formData.password.length < 6) { setError('Password must be at least 6 characters'); return false; }
    if (formData.password !== formData.confirmPassword) { setError('Passwords do not match'); return false; }
    if (!formData.agreeToTerms) { setError('Please agree to the terms and conditions'); return false; }
    if (formData.role === 'doctor') {
      if (!formData.specialization.trim()) { setError('Please enter specialization'); return false; }
      if (!formData.department.trim()) { setError('Please enter department'); return false; }
    }
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;

    try {
      setError('');
      setLoading(true);

      const userCredential = await createUserWithEmailAndPassword(auth, formData.email, formData.password);
      const user = userCredential.user;

      await updateProfile(user, { displayName: formData.fullName });

      // ✅ Store in users collection
      await setDoc(doc(firestore, 'users', user.uid), {
        uid: user.uid,
        fullName: formData.fullName,
        email: formData.email,
        role: formData.role,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });

      // ✅ Role-specific documents
      if (formData.role === 'patient') {
        await setDoc(doc(firestore, 'patients', user.uid), {
          userId: user.uid,
          name: formData.fullName,       // ✅ name field for PatientDashboard
          email: formData.email,
          age: parseInt(formData.age),   // ✅ age field
          dateOfBirth: null,
          gender: null,
          bloodType: null,
          allergies: [],
          emergencyContact: { name: '', phone: '', relationship: '' },
          assignedDoctorId: null,
          vitalSigns: {
            heartRate: 0,
            spO2: 0,
            temperature: 0,
            lastUpdated: new Date().toISOString()
          },
          createdAt: new Date().toISOString()
        });
      } else if (formData.role === 'doctor') {
        await setDoc(doc(firestore, 'doctors', user.uid), {
          userId: user.uid,
          fullName: formData.fullName,
          email: formData.email,
          specialization: formData.specialization,
          department: formData.department,
          patients: [],
          createdAt: new Date().toISOString()
        });
      } else if (formData.role === 'admin') {
        await setDoc(doc(firestore, 'admins', user.uid), {
          userId: user.uid,
          fullName: formData.fullName,
          permissions: ['manage_users', 'view_reports'],
          department: 'Administration',
          createdAt: new Date().toISOString()
        });
      }

      if (formData.role === 'doctor') navigate('/doctor-dashboard', { replace: true });
      else if (formData.role === 'patient') navigate('/patient-dashboard', { replace: true });
      else if (formData.role === 'admin') navigate('/admin-dashboard', { replace: true });

    } catch (err) {
      console.error('Registration error:', err);
      if (err.code === 'auth/email-already-in-use') setError('This email is already registered. Please login instead.');
      else if (err.code === 'auth/invalid-email') setError('Invalid email address format.');
      else if (err.code === 'auth/weak-password') setError('Password is too weak. Please use a stronger password.');
      else setError('Failed to create account. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(135deg, #e0f2fe 0%, #f0fdf4 50%, #faf5ff 100%)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px',
      fontFamily: "'Segoe UI', system-ui, sans-serif"
    }}>
      <div style={{ width: '100%', maxWidth: '460px' }}>
        <div style={{
          background: 'white',
          borderRadius: '24px',
          boxShadow: '0 20px 60px rgba(0,0,0,0.12)',
          padding: '40px',
          border: '1px solid rgba(255,255,255,0.8)'
        }}>
          {/* Header */}
          <div style={{ textAlign: 'center', marginBottom: '32px' }}>
            <div style={{
              width: '56px', height: '56px',
              background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)',
              borderRadius: '16px',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 16px',
              fontSize: '24px'
            }}>❤️</div>
            <h1 style={{ fontSize: '26px', fontWeight: '700', color: '#1e293b', margin: '0 0 6px' }}>
              Create Account
            </h1>
            <p style={{ color: '#64748b', fontSize: '14px', margin: 0 }}>
              Smart Patient Health Monitoring System
            </p>
          </div>

          {/* Error */}
          {error && (
            <div style={{
              marginBottom: '20px',
              background: '#fef2f2',
              border: '1px solid #fecaca',
              borderLeft: '4px solid #ef4444',
              color: '#dc2626',
              padding: '12px 16px',
              borderRadius: '10px',
              fontSize: '14px',
              fontWeight: '500'
            }}>
              {error}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>

            {/* Full Name */}
            <div>
              <label style={labelStyle}>Full Name</label>
              <input
                type="text" name="fullName" value={formData.fullName}
                onChange={handleChange} placeholder="Enter your full name"
                required disabled={loading} style={inputStyle}
              />
            </div>

            {/* Email */}
            <div>
              <label style={labelStyle}>Email Address</label>
              <input
                type="email" name="email" value={formData.email}
                onChange={handleChange} placeholder="Enter your email"
                required disabled={loading} style={inputStyle}
              />
            </div>

            {/* Role */}
            <div>
              <label style={labelStyle}>Select Role</label>
              <select
                name="role" value={formData.role}
                onChange={handleChange} required disabled={loading}
                style={{ ...inputStyle, background: 'white', cursor: 'pointer' }}
              >
                <option value="">-- Choose Your Role --</option>
                <option value="patient">Patient</option>
                <option value="doctor">Doctor</option>
                <option value="admin">Admin</option>
              </select>
            </div>

            {/* ✅ Age — only for patients */}
            {formData.role === 'patient' && (
              <div>
                <label style={labelStyle}>Age</label>
                <input
                  type="number" name="age" value={formData.age}
                  onChange={handleChange} placeholder="Enter your age"
                  min="1" max="150" required disabled={loading} style={inputStyle}
                />
              </div>
            )}

            {/* Doctor fields */}
            {formData.role === 'doctor' && (
              <>
                <div>
                  <label style={labelStyle}>Specialization</label>
                  <input
                    type="text" name="specialization" value={formData.specialization}
                    onChange={handleChange} placeholder="e.g. Cardiology, Neurology"
                    disabled={loading} style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Department</label>
                  <input
                    type="text" name="department" value={formData.department}
                    onChange={handleChange} placeholder="e.g. ICU, General Ward"
                    disabled={loading} style={inputStyle}
                  />
                </div>
              </>
            )}

            {/* Password */}
            <div>
              <label style={labelStyle}>Password</label>
              <input
                type="password" name="password" value={formData.password}
                onChange={handleChange} placeholder="Min 6 characters"
                required disabled={loading} style={inputStyle}
              />
            </div>

            {/* Confirm Password */}
            <div>
              <label style={labelStyle}>Confirm Password</label>
              <input
                type="password" name="confirmPassword" value={formData.confirmPassword}
                onChange={handleChange} placeholder="Repeat your password"
                required disabled={loading} style={inputStyle}
              />
            </div>

            {/* Terms */}
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
              <input
                type="checkbox" name="agreeToTerms" checked={formData.agreeToTerms}
                onChange={handleChange} disabled={loading}
                style={{ width: '18px', height: '18px', marginTop: '2px', cursor: 'pointer', accentColor: '#3b82f6' }}
              />
              <label style={{ fontSize: '13px', color: '#64748b', lineHeight: '1.5', cursor: 'pointer' }}>
                I agree to the{' '}
                <span style={{ color: '#3b82f6', fontWeight: '600' }}>Terms and Conditions</span>
                {' '}and{' '}
                <span style={{ color: '#3b82f6', fontWeight: '600' }}>Privacy Policy</span>
              </label>
            </div>

            {/* Submit */}
            <button
              type="button"
              onClick={handleSubmit}
              disabled={loading}
              style={{
                width: '100%',
                background: loading ? '#94a3b8' : 'linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)',
                color: 'white',
                fontWeight: '600',
                fontSize: '15px',
                padding: '14px',
                borderRadius: '12px',
                border: 'none',
                cursor: loading ? 'not-allowed' : 'pointer',
                transition: 'all 0.2s',
                boxShadow: loading ? 'none' : '0 4px 15px rgba(59,130,246,0.4)',
                marginTop: '4px'
              }}
            >
              {loading ? '⏳ Creating Account...' : '🚀 Create Account'}
            </button>
          </div>

          {/* Login link */}
          <div style={{ textAlign: 'center', marginTop: '24px' }}>
            <p style={{ fontSize: '14px', color: '#64748b' }}>
              Already have an account?{' '}
              <Link to="/login" style={{ color: '#3b82f6', fontWeight: '600', textDecoration: 'none' }}>
                Login here
              </Link>
            </p>
          </div>

          <div style={{
            marginTop: '20px',
            paddingTop: '20px',
            borderTop: '1px solid #f1f5f9',
            textAlign: 'center'
          }}>
            <p style={{ fontSize: '12px', color: '#94a3b8' }}>
              Roles: Doctor · Patient · Admin
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

const labelStyle = {
  display: 'block',
  fontSize: '13px',
  fontWeight: '600',
  color: '#374151',
  marginBottom: '6px'
};

const inputStyle = {
  width: '100%',
  padding: '12px 16px',
  border: '1.5px solid #e2e8f0',
  borderRadius: '10px',
  fontSize: '14px',
  color: '#1e293b',
  outline: 'none',
  transition: 'border-color 0.2s',
  boxSizing: 'border-box',
  fontFamily: 'inherit'
};

export default Register;