import React from 'react';
import { Settings, Bell, User } from 'lucide-react';

const Header = () => {
  return (
    <header className="dashboard-header">
      <div className="header-search">
        <input type="text" placeholder="Search for nodes, policies, or alerts..." />
      </div>
      <div className="header-actions">
        <button className="action-btn">
          <Bell size={20} />
        </button>
        <button className="action-btn">
          <Settings size={20} />
        </button>
        <div className="user-profile">
          <User size={24} />
        </div>
      </div>
    </header>
  );
};

export default Header;
