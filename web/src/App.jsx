import React, { useState, useEffect } from 'react';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import Dashboard from './components/Dashboard';

// Mock Data Generators
const generateTrafficData = () => {
  return Array.from({ length: 20 }, (_, i) => ({
    time: `${i}:00`,
    critical: Math.floor(Math.random() * 200) + 300,
    high: Math.floor(Math.random() * 150) + 200,
  }));
};

const PIE_DATA = [
  { name: 'Critical', value: 40, color: 'var(--color-critical)' },
  { name: 'High', value: 30, color: 'var(--color-high)' },
  { name: 'Medium', value: 20, color: 'var(--color-medium)' },
  { name: 'Low', value: 10, color: 'var(--color-low)' },
];

const TRAFFIC_LOGS = [
  { id: 1, protocol: 'TCP-VoIP', size: '450B', latency: '12ms', class: 'Critical', confidence: '98.2%' },
  { id: 2, protocol: 'UDP-Zoom', size: '1200B', latency: '45ms', class: 'High', confidence: '94.5%' },
  { id: 3, protocol: 'HTTPS', size: '800B', latency: '120ms', class: 'Medium', confidence: '89.1%' },
  { id: 4, protocol: 'FTP-Backup', size: '5MB', latency: '350ms', class: 'Low', confidence: '99.8%' },
  { id: 5, protocol: 'ICMP-Audit', size: '64B', latency: '5ms', class: 'Critical', confidence: '97.4%' },
];

function App() {
  const [data, setData] = useState(generateTrafficData());
  const [activeTab, setActiveTab] = useState('dashboard');

  useEffect(() => {
    const interval = setInterval(() => {
      setData(prev => [...prev.slice(1), {
        time: `${new Date().getSeconds()}`,
        critical: Math.floor(Math.random() * 200) + 300,
        high: Math.floor(Math.random() * 150) + 200,
      }]);
    }, 4000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="dashboard-root">
      <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} />
      <div className="content-wrapper">
        <Header />
        {activeTab === 'dashboard' && <Dashboard data={data} pieData={PIE_DATA} trafficLogs={TRAFFIC_LOGS} />}
        {/* You can add other components for other tabs here */}
      </div>
    </div>
  );
}

export default App;
