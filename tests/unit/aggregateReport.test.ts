import {expect,it} from 'vitest';
import {aggregateReport} from '../../src/frontend-kit/aggregateReport';
import type {RegistryAnalyticsResponse} from '../../src/contracts/platform';
const sample={horseCount:100,generatedAt:'2026-01-01T00:00:00Z',people:{name:'Private'},dataCoverage:{fields:[{key:'registration',count:70,percent:2},{key:'sex',count:9},{key:'breed',count:91},{key:'nativeName',count:21},{key:'nativeName',count:55},{key:'owner',count:50}]}} as unknown as RegistryAnalyticsResponse;
it('exports only unambiguous aggregate fields and suppresses small complements',()=>{
 const report=aggregateReport(sample);
 expect(report?.coverage).toEqual([{field:'registration',count:70,percent:70}]);
 expect(JSON.stringify(report)).not.toContain('Private');
 expect(aggregateReport({...sample,horseCount:19})).toBeNull();
 expect(aggregateReport({...sample,generatedAt:'invalid'})).toBeNull();
});
