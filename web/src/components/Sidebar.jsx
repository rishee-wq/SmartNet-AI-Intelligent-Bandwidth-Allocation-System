import React from 'react';
import { Activity, BarChart3, Shield, Server, Settings, Network } from 'lucide-react';

const SidebarItem = ({ icon, label, active, onClick }) => (
    <div className={`nav-item ${active ? 'active' : ''}`} onClick={onClick}>
      {icon}
      <span>{label}</span>
    </div>
  );

const Sidebar = ({ activeTab, setActiveTab }) => {
  return (
    <aside className="sidebar">
      <div className="brand-container">
        <div className="brand-icon">
          <Network size={22} color="white" />
        </div>
        <h1 style={{fontSize: '1.25rem', fontWeight: 800}}>NetPulse <span style={{color: 'var(--color-accent)'}}>AI</span></h1>
      </div>
      
      <nav className="nav-list">
        <SidebarItem 
          icon={<Activity size={18} />} 
          label="Dashboard" 
          active={activeTab === 'dashboard'} 
          onClick={() => setActiveTab('dashboard')} 
        />
        <SidebarItem 
          icon={<BarChart3 size={18} />} 
          label="Traffic Lens" 
          active={activeTab === 'analysis'} 
          onClick={() => setActiveTab('analysis')} 
        />
        <SidebarItem 
          icon={<Shield size={18} />} 
          label="Policy Engine" 
          active={activeTab === 'security'} 
          onClick={() => setActiveTab('security')} 
        />
        <SidebarItem 
          icon={<Server size={18} />} 
          label="Core Nodes" 
          active={activeTab === 'nodes'} 
          onClick={() => setActiveTab('nodes')} 
        />
      </nav>

      <div className="sidebar-footer">
        <SidebarItem 
            icon={<Settings size={18} />} 
            label="Settings" 
            active={activeTab === 'settings'} 
            onClick={() => setActiveTab('settings')} 
        />
      </div>
    </aside>
  );
};

export default Sidebar;
