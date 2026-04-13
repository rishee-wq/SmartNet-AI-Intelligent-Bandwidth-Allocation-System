import React from 'react';
import MetricCard from './MetricCard';
import TrafficChart from './TrafficChart';
import TrafficDistribution from './TrafficDistribution';
import TrafficLog from './TrafficLog';
import { ArrowUpRight, ArrowDownRight, TrendingUp, AlertCircle } from 'lucide-react';

const Dashboard = ({ data, pieData, trafficLogs }) => {
  return (
    <main className="main-content">
      <div className="grid-container">
        <MetricCard 
          icon={<ArrowUpRight size={28} color="var(--color-success)" />}
          label="Total Uplink"
          value="1.2 Gbps"
          trend="+2.5%"
        />
        <MetricCard 
          icon={<ArrowDownRight size={28} color="var(--color-warning)" />}
          label="Total Downlink"
          value="876 Mbps"
          trend="-1.2%"
        />
        <MetricCard 
          icon={<TrendingUp size={28} color="var(--color-accent)" />}
          label="Latency"
          value="12 ms"
          trend="Stable"
        />
        <MetricCard 
          icon={<AlertCircle size={28} color="var(--color-critical)" />}
          label="Active Alerts"
          value="3"
          trend="High Priority"
        />
        
        <div className="chart-container card">
          <TrafficChart data={data} />
        </div>
        
        <div className="pie-chart-container card">
          <TrafficDistribution data={pieData} />
        </div>

        <div className="log-container card">
          <TrafficLog logs={trafficLogs} />
        </div>
      </div>
    </main>
  );
};

export default Dashboard;
