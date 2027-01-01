import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './foundry-fixture.js';

const BASE_UUID = 'Compendium.world.items.Item.template00000001';

async function edit(templateSystem, changes) {
	const fx = await fixture();
	await fx.load('item.js');
	const source = (id, flags = {}) => ({ _id: id, name: 'Shell', type: 'spell', system: structuredClone(templateSystem), flags, effects: [] });
	const template = new fx.Item(source('template00000001'));
	template.uuid = BASE_UUID;
	template.compendium = 'world.items';
	fx.documents.set(BASE_UUID, template);
	fx.resolver.setCachedBaseSource(template);
	const flags = { 'item-linking': { isLinked: true, baseItem: BASE_UUID } };
	const actor = new fx.Actor({ _id: 'actor', items: [source('copy000000000001', flags)] });
	const item = actor.items.get('copy000000000001');
	const update = { system: structuredClone(changes) };
	assert.notEqual(fx.hooks.get('preUpdateItem')[0](item, update, {}), false);
	fx.mergeObject(item._source, update);
	await fx.resolver.hydrateItem(item);
	return structuredClone(item._source.system);
}

test('dnd5e 5.1+: a linked spell keeps its own method and prepared state', async () => {
	const system = await edit({ level: 5, method: 'spell', prepared: 0 }, { level: 1, method: 'innate', prepared: 1 });
	assert.deepEqual(system, { level: 5, method: 'innate', prepared: 1 });
});

test('dnd5e before 5.1: a linked spell keeps its own preparation and gains no new fields', async () => {
	const system = await edit(
		{ level: 5, preparation: { mode: 'prepared', prepared: false } },
		{ level: 1, preparation: { mode: 'innate', prepared: true } }
	);
	assert.deepEqual(system, { level: 5, preparation: { mode: 'innate', prepared: true } });
});
