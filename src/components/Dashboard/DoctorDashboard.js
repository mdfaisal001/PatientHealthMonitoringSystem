import React, { useState, useEffect, useCallback, useRef } from 'react';

import { firestore } from '../../config/firebase';
import { collection, getDocs, doc, updateDoc, getDoc, setDoc, arrayUnion, arrayRemove, onSnapshot } from 'firebase/firestore';
import { getAuth, createUserWithEmailAndPassword } from 'firebase/auth';
import { useAuth } from '../../contexts/AuthContext';
import { FaUserMd, FaUserInjured, FaPlus, FaTrash, FaHeartbeat, FaThermometerHalf, FaLungs, FaEdit, FaUserPlus } from 'react-icons/fa';
import './Dashboard.css';
import emailjs from 'emailjs-com';

const DoctorDashboard = () => {
  const { currentUser } = useAuth();
  const [doctorInfo, setDoctorInfo] = useState(null);
  const [alertedPatients, setAlertedPatients] = useState({});
  const [uiAlerts, setUiAlerts] = useState([]);
  const [myPatients, setMyPatients] = useState([]);
  const [allPatients, setAllPatients] = useState([]);
  const [availablePatients, setAvailablePatients] = useState([]);
  const [showAssignPatient, setShowAssignPatient] = useState(false);
  const [showAddNewPatient, setShowAddNewPatient] = useState(false);
  const [loading, setLoading] = useState(true);
  const [addPatientLoading, setAddPatientLoading] = useState(false);

  // Keep refs to active patient listeners so we can clean them up
  const patientListenersRef = useRef({});

  // New patient form state
  const [newPatient, setNewPatient] = useState({
    name: '',
    email: '',
    password: '',
    age: '',
    heartRate: '',
    spO2: '',
    temperature: ''
  });

  // ── Alert: UI toast + sound + email ──────────────────────────────────────
  const sendAlert = useCallback((patient, vitals) => {
    const now = Date.now();
    setAlertedPatients(prev => {
      const lastAlertTime = prev[patient.id] || 0;
      if (now - lastAlertTime < 60000) return prev; // 1-minute cooldown per patient

      const msgs = [];
      if (vitals.heartRate < 60 || vitals.heartRate > 100)
        msgs.push(`Heart rate ${vitals.heartRate} bpm`);
      if (vitals.spO2 < 95)
        msgs.push(`SpO2 ${vitals.spO2}%`);
      if (vitals.temperature < 36.1 || vitals.temperature > 37.2)
        msgs.push(`Temperature ${vitals.temperature}°C`);

      if (msgs.length === 0) return prev;

      // Push UI toast
      const alertId = now + Math.random();
      setUiAlerts(a => [...a, { id: alertId, patientName: patient.name, messages: msgs }]);
      setTimeout(() => {
        setUiAlerts(a => a.filter(x => x.id !== alertId));
      }, 8000);

      // Sound
      const audio = new Audio('/alert.mp3');
      audio.play().catch(() => {});

      // Email via EmailJS
      emailjs.send(
        'service_5v13hlv',
        'template_6fhxyar',
        {
          name: patient.name,
          heartRate: vitals.heartRate,
          spo2: vitals.spO2,
          temperature: vitals.temperature,
          alertType: msgs.join(', ')
        },
        '31qWlpGqMndx9DzJT'
      )
        .then(() => console.log('Alert email sent for', patient.name))
        .catch(err => console.error('EmailJS error:', err));

      return { ...prev, [patient.id]: now };
    });
  }, []);

  // ── Subscribe to real-time updates for a single patient ──────────────────
  const subscribeToPatient = useCallback((patientId) => {
    // Don't create duplicate listeners
    if (patientListenersRef.current[patientId]) {
      console.log(`Already subscribed to patient ${patientId}`);
      return;
    }

    const patientRef = doc(firestore, 'patients', patientId);
    const unsubscribe = onSnapshot(
      patientRef,
      (docSnap) => {
        if (!docSnap.exists()) {
          console.log(`Patient ${patientId} document does not exist`);
          return;
        }

        const data = { id: docSnap.id, ...docSnap.data() };
        
        console.log(`🔄 Real-time update for patient ${data.name || patientId}:`, {
          heartRate: data.vitalSigns?.heartRate,
          spO2: data.vitalSigns?.spO2,
          temperature: data.vitalSigns?.temperature,
          timestamp: data.vitalSigns?.lastUpdated
        });

        // Update this specific patient in the myPatients array
        setMyPatients(prev => {
          const index = prev.findIndex(p => p.id === patientId);
          if (index !== -1) {
            // Create a new array with the updated patient data
            const newPatients = [...prev];
            newPatients[index] = { ...data };
            return newPatients;
          } else {
            // Add new patient
            return [...prev, { ...data }];
          }
        });

        // Check vitals and fire alert if abnormal
        const v = data.vitalSigns;
        if (v) {
          const isAbnormal =
            v.heartRate < 60 || v.heartRate > 100 ||
            v.spO2 < 95 ||
            v.temperature < 36.1 || v.temperature > 37.2;
          if (isAbnormal) sendAlert(data, v);
        }
      },
      (error) => {
        console.error(`❌ Error listening to patient ${patientId}:`, error);
      }
    );

    patientListenersRef.current[patientId] = unsubscribe;
    console.log(`✅ Subscribed to real-time updates for patient ${patientId}`);
  }, [sendAlert]);

  // ── Unsubscribe a patient listener ────────────────────────────────────────
  const unsubscribeFromPatient = useCallback((patientId) => {
    if (patientListenersRef.current[patientId]) {
      patientListenersRef.current[patientId]();
      delete patientListenersRef.current[patientId];
      console.log(`🔕 Unsubscribed from patient ${patientId}`);
    }
  }, []);

  // ── Unsubscribe all patient listeners ─────────────────────────────────────
  const unsubscribeAll = useCallback(() => {
    Object.keys(patientListenersRef.current).forEach(patientId => {
      patientListenersRef.current[patientId]();
    });
    patientListenersRef.current = {};
    console.log('🔕 Unsubscribed from all patients');
  }, []);

  // ── Listen to the doctor doc (to get patient ID list) ────────────────────
  useEffect(() => {
    if (!currentUser?.uid) return;

    console.log('👨‍⚕️ Setting up doctor dashboard for:', currentUser.uid);

    const doctorRef = doc(firestore, 'doctors', currentUser.uid);
    const unsubscribeDoctor = onSnapshot(doctorRef, async (docSnap) => {
      if (!docSnap.exists()) {
        console.log('No doctor document found');
        setLoading(false);
        return;
      }

      const data = docSnap.data();
      setDoctorInfo(data);

      const patientIds = data.patients || [];
      console.log('📋 Current patient IDs:', patientIds);

      // Unsubscribe listeners for patients no longer in list
      Object.keys(patientListenersRef.current).forEach(id => {
        if (!patientIds.includes(id)) {
          unsubscribeFromPatient(id);
          setMyPatients(prev => prev.filter(p => p.id !== id));
        }
      });

      // Subscribe to any new patients
      patientIds.forEach(id => subscribeToPatient(id));

      // If no patients, clear the list
      if (patientIds.length === 0) {
        setMyPatients([]);
      }

      setLoading(false);
    });

    return () => {
      console.log('🧹 Cleaning up doctor dashboard');
      unsubscribeDoctor();
      unsubscribeAll();
    };
  }, [currentUser?.uid, subscribeToPatient, unsubscribeFromPatient, unsubscribeAll]);

  // ── Fetch all patients for the assign panel ───────────────────────────────
  const fetchAllPatients = useCallback(async () => {
    try {
      const patientsCollection = collection(firestore, 'patients');
      const patientsSnapshot = await getDocs(patientsCollection);
      const patientsList = patientsSnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setAllPatients(patientsList);
    } catch (error) {
      console.error('Error fetching all patients:', error);
    }
  }, []);

  useEffect(() => {
    if (currentUser?.uid) {
      fetchAllPatients();
    }
  }, [currentUser?.uid, fetchAllPatients]);

  useEffect(() => {
    if (doctorInfo && allPatients.length > 0) {
      const myPatientIds = doctorInfo.patients || [];
      const available = allPatients.filter(
        patient => !myPatientIds.includes(patient.id)
      );
      setAvailablePatients(available);
    }
  }, [doctorInfo, allPatients]);

  const generateDummyVitals = () => ({
    heartRate: Math.floor(Math.random() * (100 - 60 + 1)) + 60,
    spO2: Math.floor(Math.random() * (100 - 95 + 1)) + 95,
    temperature: (Math.random() * (37.5 - 36.5) + 36.5).toFixed(1)
  });

  const fillDummyPatientData = () => {
    const vitals = generateDummyVitals();
    setNewPatient({
      ...newPatient,
      age: Math.floor(Math.random() * (80 - 18 + 1)) + 18,
      heartRate: vitals.heartRate,
      spO2: vitals.spO2,
      temperature: vitals.temperature
    });
  };

  const handleAddNewPatient = async (e) => {
    e.preventDefault();

    if (!newPatient.name || !newPatient.email || !newPatient.password || !newPatient.age) {
      alert('❌ Please fill in all required fields.');
      return;
    }
    if (newPatient.password.length < 6) {
      alert('❌ Password must be at least 6 characters long.');
      return;
    }

    setAddPatientLoading(true);

    try {
      const auth = getAuth();
      const userCredential = await createUserWithEmailAndPassword(auth, newPatient.email, newPatient.password);
      const userId = userCredential.user.uid;

      await setDoc(doc(firestore, 'users', userId), {
        uid: userId,
        fullName: newPatient.name,
        email: newPatient.email,
        role: 'patient',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });

      await setDoc(doc(firestore, 'patients', userId), {
        userId,
        name: newPatient.name,
        email: newPatient.email,
        age: parseInt(newPatient.age),
        dateOfBirth: null,
        gender: null,
        bloodType: null,
        allergies: [],
        emergencyContact: {},
        assignedDoctorId: currentUser.uid,
        vitalSigns: {
          heartRate: parseInt(newPatient.heartRate) || 0,
          spO2: parseInt(newPatient.spO2) || 0,
          temperature: parseFloat(newPatient.temperature) || 0,
          lastUpdated: new Date().toISOString()
        },
        createdAt: new Date().toISOString()
      });

      await updateDoc(doc(firestore, 'doctors', currentUser.uid), {
        patients: arrayUnion(userId)
      });

      setNewPatient({ name: '', email: '', password: '', age: '', heartRate: '', spO2: '', temperature: '' });
      await fetchAllPatients();
      alert('✅ Patient created and added to your care successfully!');
      setShowAddNewPatient(false);
    } catch (error) {
      console.error('Error adding patient:', error);
      if (error.code === 'auth/email-already-in-use') {
        alert('❌ Error: This email is already registered.\n\nPlease use a different email address.');
      } else if (error.code === 'auth/invalid-email') {
        alert('❌ Error: Invalid email address format.');
      } else if (error.code === 'auth/weak-password') {
        alert('❌ Error: Password is too weak.\nPassword must be at least 6 characters long.');
      } else {
        alert(`❌ Error adding patient:\n\n${error.message}`);
      }
    } finally {
      setAddPatientLoading(false);
    }
  };

  const handleAssignExistingPatient = async (patientId) => {
    try {
      await updateDoc(doc(firestore, 'doctors', currentUser.uid), { patients: arrayUnion(patientId) });
      await updateDoc(doc(firestore, 'patients', patientId), { assignedDoctorId: currentUser.uid });
      await fetchAllPatients();
      alert('✅ Patient assigned to your care successfully!');
      setShowAssignPatient(false);
    } catch (error) {
      console.error('Error assigning patient:', error);
      alert('❌ Error assigning patient: ' + error.message);
    }
  };

  const handleRemovePatient = async (patientId) => {
    if (window.confirm('⚠️ Are you sure you want to remove this patient from your care?')) {
      try {
        await updateDoc(doc(firestore, 'doctors', currentUser.uid), { patients: arrayRemove(patientId) });
        await updateDoc(doc(firestore, 'patients', patientId), { assignedDoctorId: null });
        await fetchAllPatients();
        alert('✅ Patient removed from your care successfully!');
      } catch (error) {
        console.error('Error removing patient:', error);
        alert('❌ Error removing patient: ' + error.message);
      }
    }
  };

  const getVitalStatus = (type, value) => {
    if (type === 'temperature') return value >= 36.1 && value <= 37.2 ? 'Normal' : value > 37.2 ? 'High' : 'Low';
    if (type === 'heartRate') return value >= 60 && value <= 100 ? 'Normal' : value > 100 ? 'High' : 'Low';
    if (type === 'spo2') return value >= 95 ? 'Good' : 'Low';
    return 'Unknown';
  };

  const getVitalColor = (type, value) => {
    const status = getVitalStatus(type, value);
    return status === 'Normal' || status === 'Good' ? '#10b981' : '#ef4444';
  };

  if (loading) {
    return (
      <div className="dashboard-container">
        <div className="loading-container">
          <div className="spinner"></div>
          <p>Loading doctor dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard-container">

      {/* ── Alert Toast Container ─────────────────────────────────────────── */}
      {uiAlerts.length > 0 && (
        <div style={{
          position: 'fixed', top: 20, right: 20,
          zIndex: 9999, display: 'flex',
          flexDirection: 'column', gap: '10px'
        }}>
          {uiAlerts.map(alert => (
            <div key={alert.id} style={{
              background: '#fef2f2',
              border: '2px solid #ef4444',
              borderRadius: '12px',
              padding: '16px 20px',
              minWidth: '300px',
              maxWidth: '380px',
              boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
              animation: 'slideIn 0.3s ease'
            }}>
              <div style={{ fontWeight: 'bold', color: '#ef4444', marginBottom: '6px', fontSize: '15px' }}>
                ⚠️ Alert — {alert.patientName}
              </div>
              {alert.messages.map((msg, i) => (
                <div key={i} style={{ fontSize: '13px', color: '#7f1d1d', marginBottom: '2px' }}>
                  • {msg}
                </div>
              ))}
              <div style={{ fontSize: '11px', color: '#9ca3af', marginTop: '8px' }}>
                Email alert sent to doctor
              </div>
              <button
                onClick={() => setUiAlerts(prev => prev.filter(a => a.id !== alert.id))}
                style={{
                  marginTop: '8px', fontSize: '12px',
                  background: 'none', border: 'none',
                  color: '#ef4444', cursor: 'pointer', padding: 0
                }}
              >
                Dismiss
              </button>
            </div>
          ))}
        </div>
      )}

      {/* ── Header ───────────────────────────────────────────────────────── */}
      <div className="dashboard-header">
        <h1><FaUserMd /> Doctor Dashboard</h1>
        {doctorInfo && (
          <div>
            <p>Welcome, Dr. {doctorInfo.fullName}</p>
            <p className="text-sm text-gray-600">
              {doctorInfo.specialization} | {doctorInfo.department}
            </p>
          </div>
        )}
      </div>

      {/* ── Live indicator ───────────────────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
        <span style={{
          width: '10px', height: '10px', borderRadius: '50%',
          background: '#10b981', display: 'inline-block',
          boxShadow: '0 0 0 0 rgba(16,185,129,0.4)',
          animation: 'pulse 2s infinite'
        }} />
        <span style={{ fontSize: '13px', color: '#6b7280' }}>Live vitals — updates in real time</span>
        <style>{`
          @keyframes pulse {
            0% { box-shadow: 0 0 0 0 rgba(16,185,129,0.5); }
            70% { box-shadow: 0 0 0 8px rgba(16,185,129,0); }
            100% { box-shadow: 0 0 0 0 rgba(16,185,129,0); }
          }
          @keyframes slideIn {
            from {
              transform: translateX(100%);
              opacity: 0;
            }
            to {
              transform: translateX(0);
              opacity: 1;
            }
          }
        `}</style>
      </div>

      {/* ── Stats ────────────────────────────────────────────────────────── */}
      <div className="stats-section" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '20px', marginBottom: '30px' }}>
        <div className="stat-card" style={{ background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)', color: 'white', padding: '24px', borderRadius: '16px', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}>
          <div style={{ fontSize: '14px', opacity: 0.9 }}>Total Patients</div>
          <div style={{ fontSize: '32px', fontWeight: 'bold', marginTop: '8px' }}>{myPatients.length}</div>
        </div>
        <div className="stat-card" style={{ background: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)', color: 'white', padding: '24px', borderRadius: '16px', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}>
          <div style={{ fontSize: '14px', opacity: 0.9 }}>Specialization</div>
          <div style={{ fontSize: '20px', fontWeight: 'bold', marginTop: '8px' }}>{doctorInfo?.specialization || 'N/A'}</div>
        </div>
        <div className="stat-card" style={{ background: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)', color: 'white', padding: '24px', borderRadius: '16px', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}>
          <div style={{ fontSize: '14px', opacity: 0.9 }}>Department</div>
          <div style={{ fontSize: '20px', fontWeight: 'bold', marginTop: '8px' }}>{doctorInfo?.department || 'N/A'}</div>
        </div>
      </div>

      {/* ── Action Buttons ───────────────────────────────────────────────── */}
      <div style={{ display: 'flex', gap: '16px', marginBottom: '30px', flexWrap: 'wrap' }}>
        <button
          onClick={() => { setShowAddNewPatient(!showAddNewPatient); setShowAssignPatient(false); }}
          className="add-button"
          style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
        >
          <FaUserPlus /> {showAddNewPatient ? 'Cancel' : 'Add New Patient'}
        </button>
        <button
          onClick={() => { setShowAssignPatient(!showAssignPatient); setShowAddNewPatient(false); }}
          className="add-button"
          style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)' }}
        >
          <FaEdit /> {showAssignPatient ? 'Cancel' : 'Assign Existing Patient'}
        </button>
      </div>

      {/* ── Add New Patient Form ─────────────────────────────────────────── */}
      {showAddNewPatient && (
        <div className="add-user-section" style={{ marginBottom: '30px' }}>
          <h2><FaUserPlus /> Create New Patient Account</h2>
          <form onSubmit={handleAddNewPatient} className="user-form">
            <div className="form-row">
              <input type="text" placeholder="Full Name *" value={newPatient.name}
                onChange={(e) => setNewPatient({ ...newPatient, name: e.target.value })} required />
              <input type="email" placeholder="Email *" value={newPatient.email}
                onChange={(e) => setNewPatient({ ...newPatient, email: e.target.value })} required />
            </div>
            <div className="form-row">
              <input type="password" placeholder="Password (min 6 characters) *" value={newPatient.password}
                onChange={(e) => setNewPatient({ ...newPatient, password: e.target.value })} required minLength="6" />
              <input type="number" placeholder="Age *" value={newPatient.age}
                onChange={(e) => setNewPatient({ ...newPatient, age: e.target.value })} required min="1" max="150" />
            </div>
            <div className="vitals-section">
              <h3><FaHeartbeat /> Vital Signs (Optional)</h3>
              <div className="form-row">
                <input type="number" placeholder="Heart Rate (bpm)" value={newPatient.heartRate}
                  onChange={(e) => setNewPatient({ ...newPatient, heartRate: e.target.value })} min="0" max="300" />
                <input type="number" placeholder="SpO2 (%)" value={newPatient.spO2}
                  onChange={(e) => setNewPatient({ ...newPatient, spO2: e.target.value })} min="0" max="100" />
                <input type="number" step="0.1" placeholder="Temperature (°C)" value={newPatient.temperature}
                  onChange={(e) => setNewPatient({ ...newPatient, temperature: e.target.value })} min="30" max="45" />
              </div>
              <button type="button" onClick={fillDummyPatientData} className="dummy-button">
                Fill Dummy Data
              </button>
            </div>
            <button type="submit" disabled={addPatientLoading} className="add-button">
              {addPatientLoading ? 'Creating Patient...' : 'Create & Add Patient'}
            </button>
          </form>
        </div>
      )}

      {/* ── Assign Existing Patient ──────────────────────────────────────── */}
      {showAssignPatient && (
        <div className="add-user-section" style={{ marginBottom: '30px' }}>
          <h2><FaEdit /> Assign Existing Patient to Your Care</h2>
          <div className="users-table">
            {availablePatients.length === 0 ? (
              <p className="no-data">All patients are already assigned to doctors or you have all patients.</p>
            ) : (
              availablePatients.map(patient => (
                <div key={patient.id} className="user-row patient-row">
                  <div className="user-icon"><FaUserInjured color="#10b981" size={28} /></div>
                  <div className="user-details">
                    <h4>{patient.name}</h4>
                    <p>{patient.email}</p>
                    <div className="patient-info">
                      <span className="info-badge">Age: {patient.age}</span>
                      {patient.vitalSigns && (
                        <>
                          <span className="info-badge">❤️ {patient.vitalSigns.heartRate} bpm</span>
                          <span className="info-badge">🫁 {patient.vitalSigns.spO2}%</span>
                          <span className="info-badge">🌡️ {patient.vitalSigns.temperature}°C</span>
                        </>
                      )}
                    </div>
                  </div>
                  <button onClick={() => handleAssignExistingPatient(patient.id)} className="add-button" style={{ padding: '10px 20px' }}>
                    <FaPlus /> Assign to Me
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ── My Patients ──────────────────────────────────────────────────── */}
      <div className="users-list-section">
        <h2><FaUserInjured /> My Patients ({myPatients.length})</h2>
        <div className="patients-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))', gap: '24px', marginTop: '24px' }}>
          {myPatients.length === 0 ? (
            <p className="no-data" style={{ gridColumn: '1 / -1' }}>
              No patients under your care yet. Create a new patient or assign an existing one.
            </p>
          ) : (
            myPatients.map(patient => (
              <div key={patient.id} className="patient-card" style={{
                background: 'white', borderRadius: '16px', padding: '24px',
                boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
                border: '2px solid #e5e7eb', transition: 'all 0.3s ease'
              }}>
                {/* Patient Header */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '20px', paddingBottom: '20px', borderBottom: '2px solid #f3f4f6' }}>
                  <div style={{ width: '56px', height: '56px', borderRadius: '12px', background: 'linear-gradient(135deg, #d1fae5 0%, #a7f3d0 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <FaUserInjured color="#10b981" size={28} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <h3 style={{ margin: 0, fontSize: '1.25rem', color: '#1f2937' }}>{patient.name}</h3>
                    <p style={{ margin: '4px 0 0 0', color: '#6b7280', fontSize: '0.875rem' }}>{patient.email}</p>
                    <span className="info-badge" style={{ marginTop: '8px', display: 'inline-block' }}>Age: {patient.age}</span>
                  </div>
                  {/* Live dot per card */}
                  <div title="Live" style={{
                    width: '10px', height: '10px', borderRadius: '50%',
                    background: '#10b981', flexShrink: 0,
                    boxShadow: '0 0 0 0 rgba(16,185,129,0.4)',
                    animation: 'pulse 2s infinite'
                  }} />
                </div>

                {/* Vital Signs */}
                {patient.vitalSigns && (
                  <div style={{ marginBottom: '20px' }}>
                    <h4 style={{ fontSize: '0.875rem', color: '#6b7280', marginBottom: '12px', fontWeight: 600 }}>VITAL SIGNS</h4>

                    {/* Temperature */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px', padding: '12px', background: '#fef3c7', borderRadius: '8px' }}>
                      <FaThermometerHalf color="#f59e0b" size={24} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '0.75rem', color: '#92400e' }}>Temperature</div>
                        <div style={{ fontSize: '1.5rem', fontWeight: 'bold', color: getVitalColor('temperature', patient.vitalSigns.temperature) }}>
                          {patient.vitalSigns.temperature}°C
                        </div>
                      </div>
                      <span className={`status-badge ${getVitalStatus('temperature', patient.vitalSigns.temperature).toLowerCase()}`}>
                        {getVitalStatus('temperature', patient.vitalSigns.temperature)}
                      </span>
                    </div>

                    {/* Heart Rate */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px', padding: '12px', background: '#fecdd3', borderRadius: '8px' }}>
                      <FaHeartbeat color="#e11d48" size={24} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '0.75rem', color: '#881337' }}>Heart Rate</div>
                        <div style={{ fontSize: '1.5rem', fontWeight: 'bold', color: getVitalColor('heartRate', patient.vitalSigns.heartRate) }}>
                          {patient.vitalSigns.heartRate} bpm
                        </div>
                      </div>
                      <span className={`status-badge ${getVitalStatus('heartRate', patient.vitalSigns.heartRate).toLowerCase()}`}>
                        {getVitalStatus('heartRate', patient.vitalSigns.heartRate)}
                      </span>
                    </div>

                    {/* SpO2 */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px', background: '#dbeafe', borderRadius: '8px' }}>
                      <FaLungs color="#3b82f6" size={24} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '0.75rem', color: '#1e40af' }}>Oxygen Saturation</div>
                        <div style={{ fontSize: '1.5rem', fontWeight: 'bold', color: getVitalColor('spo2', patient.vitalSigns.spO2) }}>
                          {patient.vitalSigns.spO2}%
                        </div>
                      </div>
                      <span className={`status-badge ${getVitalStatus('spo2', patient.vitalSigns.spO2).toLowerCase()}`}>
                        {getVitalStatus('spo2', patient.vitalSigns.spO2)}
                      </span>
                    </div>
                  </div>
                )}

                {/* Last Updated */}
                {patient.vitalSigns?.lastUpdated && (
                  <div style={{ fontSize: '0.75rem', color: '#9ca3af', marginBottom: '16px' }}>
                    Last updated: {new Date(patient.vitalSigns.lastUpdated).toLocaleString()}
                  </div>
                )}

                {/* Remove Button */}
                <button
                  onClick={() => handleRemovePatient(patient.id)}
                  className="delete-button"
                  style={{ width: '100%', justifyContent: 'center' }}
                >
                  <FaTrash /> Remove from My Care
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default DoctorDashboard;