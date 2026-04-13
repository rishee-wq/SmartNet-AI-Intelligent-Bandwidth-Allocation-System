import React from 'react';
import { motion } from 'framer-motion';

const MetricCard = ({ icon, label, value, trend }) => {
  return (
    <motion.div 
      className="metric-card card"
      whileHover={{ scale: 1.03 }}
      transition={{ type: "spring", stiffness: 300 }}
    >
      <div className="metric-icon">{icon}</div>
      <div className="metric-details">
        <span className="metric-label">{label}</span>
        <span className="metric-value">{value}</span>
        <span className="metric-trend">{trend}</span>
      </div>
    </motion.div>
  );
};

export default MetricCard;
