import {it,expect} from 'vitest';import {openRealDatabase} from '../helpers/realDatabase';import {horseSourceDetails} from '../../src/api/modules/sourceDetails';
it('serves narrow linked observations, not private fields, and withdraws gap notes when canonical fields are filled or the horse is hidden',async()=>{
 const db=await openRealDatabase();await db.exec("INSERT INTO horses(id,name_latin) VALUES(25021,'Source fixture'); INSERT INTO horse_public_source_basis VALUES(25021,'safe-fixture','identifier_name_offspring'); INSERT INTO horse_public_source_details VALUES(25021,'colour','کهر','safe-fixture','2026-10-19','2026-11-21'),(25021,'use_as_published','سواری آزاد','safe-fixture','2026-10-19',NULL);");const read=async()=>((await (await horseSourceDetails(db,25021)).json()) as {details:unknown[]}).details;expect(await read()).toEqual([{identityBasis:'identifier_name_offspring',field:'colour',value:'کهر',sourceUrl:'https://www.sheyhe.com/horses/pedigree/safe-fixture',observed:'2026-10-19',rechecked:'2026-11-21'},{identityBasis:'identifier_name_offspring',field:'use_as_published',value:'سواری آزاد',sourceUrl:'https://www.sheyhe.com/horses/pedigree/safe-fixture',observed:'2026-10-19',rechecked:null}]);await db.exec("UPDATE horses SET color_desc='Grey' WHERE id=25021");expect(await read()).toHaveLength(1);await db.exec('UPDATE horses SET is_active=0 WHERE id=25021');expect(await read()).toEqual([]);
});

it('withholds annotations when link basis is missing, mismatched or withdrawn',async()=>{
 const db=await openRealDatabase();
 await db.exec("INSERT INTO horses(id,name_latin) VALUES(42,'Synthetic source-boundary fixture'); INSERT INTO horse_public_source_details VALUES(42,'country_as_published','Synthetic country','fixture-slug','2026-10-19',NULL)");
 const read=async()=>((await (await horseSourceDetails(db,42)).json()) as {details:unknown[]}).details;
 expect(await read()).toEqual([]);
 await db.exec("INSERT INTO horse_public_source_basis VALUES(42,'other-slug','chip_and_name')");
 expect(await read()).toEqual([]);
 await db.exec("UPDATE horse_public_source_basis SET source_slug='fixture-slug'");
 expect(await read()).toHaveLength(1);
 await db.exec("UPDATE horse_public_source_basis SET basis='revoked'");
 expect(await read()).toEqual([]);
});
