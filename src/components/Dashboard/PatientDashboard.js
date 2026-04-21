import React, { useState, useEffect } from 'react';
import { firestore } from '../../config/firebase';
import { doc, onSnapshot, updateDoc, getDoc } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { FaThermometerHalf, FaHeartbeat, FaLungs } from 'react-icons/fa';
import './Dashboard.css';

const PatientDashboard = () => {
  const { currentUser } = useAuth();

  const [healthData, setHealthData] = useState({
    current: { temperature: 0, heartRate: 0, spo2: 0 },
    previous: { temperature: 0, heartRate: 0, spo2: 0 }
  });

  const [patientInfo, setPatientInfo] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [lastUpdate, setLastUpdate] = useState(null);

  const ESP32_IP = 'http://10.88.141.42';

  // 🔥 Firestore real-time listener
  useEffect(() => {
    if (!currentUser?.uid) {
      setIsLoading(false);
      return;
    }

    const patientRef = doc(firestore, 'patients', currentUser.uid);

    const unsubscribe = onSnapshot(patientRef, async (docSnapshot) => {
      if (docSnapshot.exists()) {
        const data = docSnapshot.data();

        // ✅ Try patients doc first, then users doc, then Firebase Auth displayName
        let displayName = data.name || data.fullName || null;

        if (!displayName) {
          try {
            const userDoc = await getDoc(doc(firestore, 'users', currentUser.uid));
            if (userDoc.exists()) {
              displayName = userDoc.data().fullName || currentUser.displayName || 'Patient';
            }
          } catch (e) {
            displayName = currentUser.displayName || 'Patient';
          }
        }

        setPatientInfo({
          name: displayName,
          age: data.age || null,
          email: data.email || currentUser.email
        });

        if (data.vitalSigns) {
          const newVitals = {
            temperature: Number(data.vitalSigns.temperature) || 0,
            heartRate: Number(data.vitalSigns.heartRate) || 0,
            spo2: Number(data.vitalSigns.spO2) || 0
          };

          setHealthData((prev) => {
            const hasChanged =
              prev.current.temperature !== newVitals.temperature ||
              prev.current.heartRate !== newVitals.heartRate ||
              prev.current.spo2 !== newVitals.spo2;

            if (!hasChanged) return prev;
            return { current: newVitals, previous: prev.current };
          });

          if (data.vitalSigns.lastUpdated) {
            setLastUpdate(new Date(data.vitalSigns.lastUpdated));
          }
        }

        setIsLoading(false);
        setErrorMessage('');
      } else {
        setIsLoading(false);
        setErrorMessage('No patient data found.');
      }
    });

    return () => unsubscribe();
  }, [currentUser?.uid]);

  // 🔁 Auto-fetch from ESP32
  useEffect(() => {
    if (!currentUser?.uid) return;

    const fetchVitals = async () => {
      try {
        const response = await fetch(`${ESP32_IP}/vitals`);
        const sensorData = await response.json();

        const newVitals = {
          temperature: Number(sensorData.temperature) || 0,
          heartRate: Number(sensorData.heartRate) || 0,
          spO2: Number(sensorData.spO2) || 0,
          lastUpdated: new Date().toISOString()
        };

        const patientRef = doc(firestore, 'patients', currentUser.uid);

        setHealthData((prev) => {
          const hasChanged =
            prev.current.temperature !== newVitals.temperature ||
            prev.current.heartRate !== newVitals.heartRate ||
            prev.current.spo2 !== newVitals.spO2;

          if (hasChanged) {
            updateDoc(patientRef, { vitalSigns: newVitals });
            return {
              current: {
                temperature: newVitals.temperature,
                heartRate: newVitals.heartRate,
                spo2: newVitals.spO2
              },
              previous: prev.current
            };
          }
          return prev;
        });
      } catch (err) {
        console.log('ESP32 error:', err.message);
      }
    };

    const interval = setInterval(fetchVitals, 2000);
    return () => clearInterval(interval);
  }, [currentUser?.uid]);

  const getStatusColor = (type, value) => {
    if (type === 'temperature') return value >= 36.1 && value <= 37.2 ? '#10b981' : '#ef4444';
    if (type === 'heartRate') return value >= 60 && value <= 100 ? '#10b981' : '#ef4444';
    if (type === 'spo2') return value >= 95 ? '#10b981' : '#ef4444';
    return '#94a3b8';
  };

  const getStatusText = (type, value) => {
    if (type === 'temperature') return value >= 36.1 && value <= 37.2 ? 'Normal' : value > 37.2 ? 'High' : 'Low';
    if (type === 'heartRate') return value >= 60 && value <= 100 ? 'Normal' : value > 100 ? 'High' : 'Low';
    if (type === 'spo2') return value >= 95 ? 'Good' : 'Low';
    return 'Unknown';
  };

  if (!currentUser) return <p>Please login</p>;

  return (
    <div className="dashboard-container">
      <div className="dashboard-header">
        <h1>Patient Health Monitoring Dashboard</h1>
        {patientInfo && (
          <p>
            Welcome, <strong>{patientInfo.name}</strong>
            {patientInfo.age ? ` | Age: ${patientInfo.age}` : ''}
          </p>
        )}
        {lastUpdate && (
          <p className="last-update">Last updated: {lastUpdate.toLocaleString()}</p>
        )}
      </div>

      {isLoading && <p>Loading...</p>}
      {!isLoading && errorMessage && <p>{errorMessage}</p>}

      {!isLoading && !errorMessage && (
        <div className="health-cards-grid">

          {/* Temperature */}
          <div className="health-card temperature-card">
            <div className="card-header">
              <div className="card-icon temperature-icon">
                <FaThermometerHalf size={28} />
              </div>
              <div className="card-title">
                <h3>Body Temperature</h3>
                <span className={`status-badge ${getStatusText('temperature', healthData.current.temperature).toLowerCase()}`}>
                  {getStatusText('temperature', healthData.current.temperature)}
                </span>
              </div>
            </div>
            <div className="card-body">
              <div className="card-value">
                <span className="value-number" style={{ color: getStatusColor('temperature', healthData.current.temperature) }}>
                  {healthData.current.temperature.toFixed(1)}
                </span>
                <span className="value-unit">°C</span>
              </div>
              <div className="previous-value">Last: {healthData.previous.temperature.toFixed(1)} °C</div>
              <div className="card-range">Normal range: 36.1 - 37.2°C</div>
            </div>
          </div>

          {/* Heart Rate */}
          <div className="health-card heartrate-card">
            <div className="card-header">
              <div className="card-icon heartrate-icon">
                <FaHeartbeat size={28} />
              </div>
              <div className="card-title">
                <h3>Heart Rate</h3>
                <span className={`status-badge ${getStatusText('heartRate', healthData.current.heartRate).toLowerCase()}`}>
                  {getStatusText('heartRate', healthData.current.heartRate)}
                </span>
              </div>
            </div>
            <div className="card-body">
              <div className="card-value">
                <span className="value-number" style={{ color: getStatusColor('heartRate', healthData.current.heartRate) }}>
                  {healthData.current.heartRate}
                </span>
                <span className="value-unit">bpm</span>
              </div>
              <div className="previous-value">Last: {healthData.previous.heartRate} bpm</div>
              <div className="card-range">Normal range: 60 - 100 bpm</div>
            </div>
          </div>

          {/* SpO2 */}
          <div className="health-card spo2-card">
            <div className="card-header">
              <div className="card-icon spo2-icon">
                <FaLungs size={28} />
              </div>
              <div className="card-title">
                <h3>Oxygen Saturation</h3>
                <span className={`status-badge ${getStatusText('spo2', healthData.current.spo2).toLowerCase()}`}>
                  {getStatusText('spo2', healthData.current.spo2)}
                </span>
              </div>
            </div>
            <div className="card-body">
              <div className="card-value">
                <span className="value-number" style={{ color: getStatusColor('spo2', healthData.current.spo2) }}>
                  {healthData.current.spo2}
                </span>
                <span className="value-unit">%</span>
              </div>
              <div className="previous-value">Last: {healthData.previous.spo2} %</div>
              <div className="card-range">Normal range: ≥ 95%</div>
            </div>
          </div>

        </div>
      )}
    </div>
  );
};

export default PatientDashboard;