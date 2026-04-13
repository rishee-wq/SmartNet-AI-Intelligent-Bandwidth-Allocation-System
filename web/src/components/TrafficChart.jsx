import React from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

const TrafficChart = ({ data }) => {
  return (
    <>
      <h3 className="chart-title">Real-time Bandwidth Allocation</h3>
      <ResponsiveContainer width="100%" height={300}>
        <AreaChart data={data}>
          <defs>
            <linearGradient id="colorCritical" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--color-critical)" stopOpacity={0.7}/>
              <stop offset="95%" stopColor="var(--color-critical)" stopOpacity={0}/>
            </linearGradient>
            <linearGradient id="colorHigh" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--color-high)" stopOpacity={0.7}/>
              <stop offset="95%" stopColor="var(--color-high)" stopOpacity={0}/>
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
          <XAxis dataKey="time" stroke="var(--text-color-secondary)" />
          <YAxis stroke="var(--text-color-secondary)" />
          <Tooltip
            contentStyle={{
              backgroundColor: 'var(--background-color-offset)',
              borderColor: 'var(--border-color)',
              color: 'var(--text-color-primary)'
            }}
          />
          <Area type="monotone" dataKey="critical" stroke="var(--color-critical)" fillOpacity={1} fill="url(#colorCritical)" />
          <Area type="monotone" dataKey="high" stroke="var(--color-high)" fillOpacity={1} fill="url(#colorHigh)" />
        </AreaChart>
      </ResponsiveContainer>
    </>
  );
};

export default TrafficChart;
