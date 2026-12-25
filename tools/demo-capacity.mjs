// Scenario calculator only. Pass measured PER-JOURNEY costs after subtracting background work.
// Inputs: Worker requests, Hyperdrive queries, D1 rows read, D1 rows written, Supabase egress bytes.
// No network, no production configuration, no billing calls. Use a separate invocation for failover.
const costs = process.argv.slice(2).map(Number);
if (costs.length!==5 || !costs.some(v=>v>0) || costs.some(v=>!Number.isFinite(v)||v<0)) {
  console.error('Usage: node tools/demo-capacity.mjs workerRequests hyperdriveQueries d1Reads d1Writes supabaseBytes');
  process.exit(1);
}
const budgets = [
  ['Workers',100000],['Hyperdrive',100000],['D1 reads',5000000],['D1 writes',100000],
  ['Supabase uncached egress (31-day allocation)',5000000000/31]
];
const scenarios=budgets.flatMap(([resource,limit],i)=>costs[i]===0?[]:[{
  resource, costPerJourney:costs[i], dailyJourneys:Math.floor(0.70*limit/costs[i])
}]).sort((a,b)=>a.dailyJourneys-b.dailyJourneys);
console.log(JSON.stringify({reserve:0.30,limitingResource:scenarios[0].resource,scenarios},null,2));
