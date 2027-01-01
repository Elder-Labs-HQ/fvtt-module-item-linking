import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './foundry-fixture.js';

const BASE_UUID = 'Compendium.world.items.Item.template00000001';

function spell(id, properties, flags = {}) {
	return { _id: id, name: 'Shell', type: 'spell', system: { level: 5, properties }, flags, effects: [] };
}

async function setup(linkPropertyExceptions, { base = ['vocal', 'somatic', 'concentration'], local = base } = {}) {
	const fx = await fixture();
	await fx.load('item.js');
	const template = new fx.Item(spell('template00000001', base));
	template.uuid = BASE_UUID;
	template.compendium = 'world.items';
	fx.documents.set(BASE_UUID, template);
	fx.resolver.setCachedBaseSource(template);
	const flags = { 'item-linking': { isLinked: true, baseItem: BASE_UUID, linkPropertyExceptions } };
	const actor = new fx.Actor({ _id: 'actor', items: [spell('copy000000000001', local, flags)] });
	fx.game.actors.set(actor.id, actor);
	const item = actor.items.get('copy000000000001');
	// Runs an edit through the real preUpdateItem hook, then re-applies the template as updateItem does.
	async function edit(system) {
		const changes = { system: structuredClone(system) };
		const allowed = fx.hooks.get('preUpdateItem')[0](item, changes, {}) !== false;
		if (allowed) fx.mergeObject(item._source, changes);
		await fx.resolver.hydrateItem(item);
		return allowed ? structuredClone(changes) : null;
	}
	return { fx, template, item, edit, properties: () => [...item._source.system.properties] };
}

test('an overridden component can be added and stays after the template is applied', async () => {
	const { edit, properties } = await setup('system.properties.material');
	await edit({ properties: ['vocal', 'somatic', 'concentration', 'material'] });
	assert.deepEqual(properties(), ['vocal', 'somatic', 'concentration', 'material']);
});

test('an overridden component can be removed and stays removed', async () => {
	const { edit, properties } = await setup('system.properties.material', { base: ['vocal', 'material'] });
	await edit({ properties: ['vocal'] });
	assert.deepEqual(properties(), ['vocal']);
});

test('the last component can be removed', async () => {
	const { edit, properties } = await setup('system.properties.material', { base: ['material'] });
	await edit({ properties: [] });
	assert.deepEqual(properties(), []);
});

test('components that are not overridden still follow the template', async () => {
	const { fx, template, properties } = await setup('system.properties.material', { local: ['vocal', 'material'] });
	await fx.resolver.hydrateDerivations(BASE_UUID);
	assert.deepEqual(properties(), ['vocal', 'somatic', 'concentration', 'material']);
	template._source.system.properties = ['vocal', 'ritual'];
	await fx.resolver.refreshBaseItem(template, { render: false });
	assert.deepEqual(properties(), ['vocal', 'ritual', 'material']);
});

test('only overridden components are saved when a sheet submits the whole list', async () => {
	const { edit, properties } = await setup('system.properties.material');
	// dnd5e sheets leave disabled checkboxes out of the submitted list.
	const saved = await edit({ properties: ['material'] });
	assert.deepEqual(saved.system.properties, ['vocal', 'somatic', 'concentration', 'material']);
	assert.deepEqual(properties(), ['vocal', 'somatic', 'concentration', 'material']);
});

test('an edit to components that are not overridden is cancelled', async () => {
	const { edit, properties } = await setup('system.properties.material');
	assert.equal(await edit({ properties: ['vocal', 'concentration'] }), null);
	assert.deepEqual(properties(), ['vocal', 'somatic', 'concentration']);
});

test('overriding the whole list still keeps every component local', async () => {
	for (const exceptions of ['system.properties', 'system.properties,system.properties.material']) {
		const { edit, properties } = await setup(exceptions);
		await edit({ properties: ['material'] });
		assert.deepEqual(properties(), ['material']);
	}
});

test('unlinking and copying keep the overridden component', async () => {
	const { fx, template, item } = await setup('system.properties.material', { local: ['vocal', 'material'] });
	const expected = ['vocal', 'somatic', 'concentration', 'material'];
	const update = await fx.resolver.createUnlinkUpdate(item);
	assert.deepEqual([...update['system.properties']], expected);
	const changes = fx.data.createChanges(item._source, template._source, false);
	assert.deepEqual([...changes.system.properties], expected);
});

test('copying an item whose whole list is overridden does not touch the list', async () => {
	const { fx, template, item } = await setup('system.properties,system.properties.material', { local: ['ritual'] });
	assert.equal(fx.data.createChanges(item._source, template._source, false).system?.properties, undefined);
});

test('spaces and empty entries in item overrides are ignored', async () => {
	const { edit, item, properties } = await setup(' name, system.level , ,system.properties.material,');
	await edit({ level: 3, properties: ['vocal', 'somatic', 'concentration', 'material'] });
	assert.equal(item._source.system.level, 3);
	assert.deepEqual(properties(), ['vocal', 'somatic', 'concentration', 'material']);
});

test('global exceptions accept components and spaces too', async () => {
	const { fx, edit, item, properties } = await setup('');
	fx.settings.linkPropertyExceptions = 'system.level, system.properties.material';
	await edit({ level: 3, properties: ['vocal', 'somatic', 'concentration', 'material'] });
	assert.equal(item._source.system.level, 3);
	assert.deepEqual(properties(), ['vocal', 'somatic', 'concentration', 'material']);
});
