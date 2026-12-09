export default function Piece({ ctx }) {
  const data = [
    { name: 'Done', fill: 'var(--s-done)' },
    { name: 'Waiting', fill: 'var(--s-waiting)' },
    { name: 'Blocked', fill: 'var(--s-blocked)' },
  ].map(status => ({ ...status, count: ctx.rows.referrals.filter(row => row.status === status.name).length }));
  if (!ctx.rows.referrals.length) return <p>No referrals yet.</p>;
  return <>
    <K.Charts.ResponsiveContainer width="100%" height={180}>
      <K.Charts.PieChart>
        <K.Charts.Pie data={data} dataKey="count" nameKey="name" innerRadius="45%" outerRadius="80%" stroke="none" isAnimationActive={false}>
          {data.map(status => <K.Charts.Cell key={status.name} fill={status.fill} />)}
        </K.Charts.Pie>
        <K.Charts.Tooltip contentStyle={{ backgroundColor: 'var(--well)', color: 'var(--ink)', borderColor: 'var(--rule)' }} />
      </K.Charts.PieChart>
    </K.Charts.ResponsiveContainer>
    <div>{data.map(status => <span key={status.name} style={{ marginRight: 'var(--gap)' }}>{status.name}: {status.count}</span>)}</div>
  </>;
}
