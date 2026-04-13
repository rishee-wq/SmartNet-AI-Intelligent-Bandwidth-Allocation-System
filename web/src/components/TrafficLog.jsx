import React from 'react';

const TrafficLog = ({ logs }) => {
  const getStatusColor = (className) => {
    switch(className) {
      case 'Critical': return 'var(--color-critical)';
      case 'High': return 'var(--color-high)';
      case 'Medium': return 'var(--color-medium)';
      default: return 'var(--color-low)';
    }
  }

  return (
    <>
      <h3 className="chart-title">Live Traffic Classification</h3>
      <div className="log-table-container">
        <table className="log-table">
          <thead>
            <tr>
              <th>Protocol</th>
              <th>Size</th>
              <th>Latency</th>
              <th>Class</th>
              <th>Confidence</th>
            </tr>
          </thead>
          <tbody>
            {logs.map(log => (
              <tr key={log.id}>
                <td>{log.protocol}</td>
                <td>{log.size}</td>
                <td>{log.latency}</td>
                <td>
                  <span className="status-indicator" style={{backgroundColor: getStatusColor(log.class)}}></span>
                  {log.class}
                </td>
                <td>{log.confidence}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
};

export default TrafficLog;
