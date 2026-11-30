const db = require('./db');
const { slugify, extractNumericId } = require('./slug');
const fail = (message, statusCode = 400) => { throw Object.assign(new Error(message), { statusCode }); };
const types = ['gig', 'event', 'edition', 'festival'];
function entityType(value) { if (!types.includes(value)) fail('Tipo de evento inválido.'); return value; }
function id(value) { const result = extractNumericId(value); if (!Number.isSafeInteger(result) || result <= 0) fail('Identificador inválido.'); return result; }
function text(value, max, required = false) {
	if (value != null && typeof value !== 'string') fail('Texto inválido.');
	const result = (value || '').trim();
	if (result.length > max || (required && !result)) fail(`Preenche os campos obrigatórios e respeita o limite de ${max} caracteres.`);
	return result;
}
function url(value) {
	const result = text(value, 2048);
	if (!result) return '';
	try { const parsed = new URL(result); if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) fail('Usa um endereço HTTP ou HTTPS válido.'); return parsed.href; }
	catch { fail('Usa um endereço HTTP ou HTTPS válido.'); }
}
function links(value) {
	if (!Array.isArray(value) || value.length > 10) fail('Podes adicionar até 10 ligações.');
	const result = value.map(link => ({ label: text(link?.label, 100, true), url: url(link?.url) }));
	if (result.some(link => !link.url)) fail('Preenche o endereço de cada ligação.');
	if (new Set(result.map(link => link.url)).size !== result.length) fail('Há ligações repetidas.');
	return result;
}
function pageIndex(value) { const number = Number(value || 1); if (!Number.isSafeInteger(number) || number < 1 || number > 100000) fail('Página inválida.'); return number; }
function parseLinks(value) { return typeof value === 'string' ? JSON.parse(value) : value || []; }
async function list(page = 1, search = '') {
	const pageNumber = pageIndex(page);
	const term = text(search, 200);
	const data = await db.query('SELECT id, name, slug, image, city, description FROM promoter WHERE name LIKE ? ORDER BY name, id LIMIT 25 OFFSET ' + ((pageNumber - 1) * 24), [`%${term}%`]);
	return { data: data.slice(0, 24), hasMore: data.length > 24, page: pageNumber };
}
async function get(identifier) {
	const rows = await db.query('SELECT * FROM promoter WHERE id = ?', [id(identifier)]);
	if (!rows.length) fail('Promotora não encontrada.', 404);
	return { ...rows[0], social_links: parseLinks(rows[0].social_links) };
}
async function save(identifier, body) {
	if (!body || typeof body !== 'object' || Array.isArray(body)) fail('Dados inválidos.');
	const name = text(body.name, 200, true);
	const email = text(body.email, 254);
	if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Indica um email válido.');
	const values = [name, slugify(name) || 'promotora', text(body.description, 10000), url(body.image), text(body.city, 200), email, url(body.website), JSON.stringify(links(body.social_links || []))];
	return db.transaction(async query => {
		let promoterId;
		if (identifier) {
			promoterId = id(identifier);
			const rows = await query('SELECT id FROM promoter WHERE id = ? FOR UPDATE', [promoterId]);
			if (!rows.length) fail('Promotora não encontrada.', 404);
			await query('UPDATE promoter SET name=?, slug=?, description=?, image=?, city=?, email=?, website=?, social_links=? WHERE id=?', [...values, promoterId]);
		} else {
			const result = await query('INSERT INTO promoter (name, slug, description, image, city, email, website, social_links) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', values);
			promoterId = result.insertId;
		}
		return { id: promoterId, slug: values[1], name, message: 'Promotora guardada.' };
	});
}
async function direct(type, entityId, query = db.query) {
	entityType(type);
	const rows = await query(`SELECT ticket_links FROM ${type}_public_details WHERE entity_id = ?`, [entityId]);
	const promoters = await query(`SELECT p.id, p.name, p.slug, p.image, p.city FROM ${type}_promoter ep INNER JOIN promoter p ON p.id = ep.promoter_id WHERE ep.entity_id = ? ORDER BY p.name, p.id`, [entityId]);
	return { ticket_links: parseLinks(rows[0]?.ticket_links), promoters };
}
async function ancestors(type, entityId) {
	if (type === 'festival') return [];
	if (type === 'edition') return (await db.query('SELECT festival_id FROM edition WHERE id = ?', [entityId])).map(row => ({ type: 'festival', id: row.festival_id }));
	const rows = type === 'gig'
		? await db.query('SELECT eg.event_id, ed.id AS edition_id, ed.festival_id FROM event_gig eg LEFT JOIN edition_event ee ON ee.event_id = eg.event_id LEFT JOIN edition ed ON ed.id = ee.edition_id WHERE eg.gig_id = ? ORDER BY eg.event_id, ed.id', [entityId])
		: await db.query('SELECT ed.id AS edition_id, ed.festival_id FROM edition_event ee INNER JOIN edition ed ON ed.id = ee.edition_id WHERE ee.event_id = ? ORDER BY ed.id', [entityId]);
	const result = [];
	for (const [parentType, key] of [['event', 'event_id'], ['edition', 'edition_id'], ['festival', 'festival_id']]) {
		for (const row of rows) if (row[key] && !result.some(item => item.type === parentType && item.id === row[key])) result.push({ type: parentType, id: row[key] });
	}
	return result;
}
async function details(type, identifier) {
	entityType(type);
	const entityId = id(identifier);
	const exists = await db.query(`SELECT id FROM ${type} WHERE id = ?`, [entityId]);
	if (!exists.length) fail('Evento não encontrado.', 404);
	const own = await direct(type, entityId);
	const result = { ...own, own, inherited: { ticket_links: [], promoters: [] } };
	for (const parent of await ancestors(type, entityId)) {
		const data = await direct(parent.type, parent.id);
		if (!result.inherited.ticket_links.length && data.ticket_links.length) result.inherited.ticket_links = data.ticket_links;
		for (const promoter of data.promoters) if (!result.inherited.promoters.some(item => item.id === promoter.id)) result.inherited.promoters.push(promoter);
	}
	result.ticket_links = own.ticket_links.length ? own.ticket_links : result.inherited.ticket_links;
	result.promoters = [...own.promoters, ...result.inherited.promoters.filter(parent => !own.promoters.some(item => item.id === parent.id))];
	return result;
}
async function saveDetails(type, identifier, body) {
	entityType(type);
	const entityId = id(identifier);
	if (!body || typeof body !== 'object' || Array.isArray(body)) fail('Dados inválidos.');
	const ticketLinks = links(body.ticket_links);
	if (!Array.isArray(body.promoter_ids) || body.promoter_ids.length > 20) fail('Podes associar até 20 promotoras.');
	const promoterIds = [...new Set(body.promoter_ids.map(value => { if (!Number.isSafeInteger(value) || value <= 0) fail('Promotora inválida.'); return value; }))].sort((a, b) => a - b);
	await db.transaction(async query => {
		const rows = await query(`SELECT id FROM ${type} WHERE id = ? FOR UPDATE`, [entityId]);
		if (!rows.length) fail('Evento não encontrado.', 404);
		if (promoterIds.length) {
			const found = await query(`SELECT id FROM promoter WHERE id IN (${promoterIds.map(() => '?').join(',')}) FOR UPDATE`, promoterIds);
			if (found.length !== promoterIds.length) fail('Uma das promotoras já não existe.');
		}
		await query(`INSERT INTO ${type}_public_details (entity_id, ticket_links) VALUES (?, ?) ON DUPLICATE KEY UPDATE ticket_links = VALUES(ticket_links)`, [entityId, JSON.stringify(ticketLinks)]);
		await query(`DELETE FROM ${type}_promoter WHERE entity_id = ?`, [entityId]);
		for (const promoterId of promoterIds) await query(`INSERT INTO ${type}_promoter (entity_id, promoter_id) VALUES (?, ?)`, [entityId, promoterId]);
	});
	return details(type, entityId);
}

// Group festival line-ups by edition and multi-artist concerts by event.
// Associations on individual performances still lead to the appropriate agenda entry.
async function agenda(identifier, page = 1, period = 'upcoming') {
	const promoterId = id(identifier);
	const pageNumber = pageIndex(page);
	if (!['upcoming', 'past'].includes(period)) fail('Período inválido.');
	const past = period === 'past';
	const rows = await db.query(`SELECT * FROM (
		SELECT 'gig' AS entity_type, g.id, a.name, NULL AS slug, a.image, DATE_FORMAT(g.date, '%Y-%m-%d') AS date, DATE_FORMAT(g.date, '%Y-%m-%d') AS date_end, v.name AS venue, c.name AS city
		FROM gig g INNER JOIN artist a ON a.id=g.artist_id LEFT JOIN venue v ON v.id=g.venue_id LEFT JOIN city c ON c.id=g.city_id
		WHERE NOT EXISTS (SELECT 1 FROM event_gig eg WHERE eg.gig_id=g.id)
		AND EXISTS (SELECT 1 FROM gig_promoter gp WHERE gp.entity_id=g.id AND gp.promoter_id=?)
		UNION ALL
		SELECT 'event', e.id, e.name, e.slug, COALESCE(NULLIF(e.image, ''), headliner.image), DATE_FORMAT(e.date, '%Y-%m-%d'), DATE_FORMAT(e.date, '%Y-%m-%d'), v.name, c.name
		FROM event e LEFT JOIN venue v ON v.id=e.venue_id LEFT JOIN city c ON c.id=v.city_id
		LEFT JOIN artist headliner ON e.type=1 AND headliner.id=COALESCE(e.headliner_artist_id, (
			SELECT MIN(g.artist_id) FROM event_gig eg INNER JOIN gig g ON g.id=eg.gig_id
			WHERE eg.event_id=e.id HAVING COUNT(DISTINCT g.artist_id)=1
		))
		WHERE NOT EXISTS (SELECT 1 FROM edition_event ee WHERE ee.event_id=e.id)
		AND (EXISTS (SELECT 1 FROM event_promoter ep WHERE ep.entity_id=e.id AND ep.promoter_id=?)
		OR EXISTS (SELECT 1 FROM event_gig eg INNER JOIN gig_promoter gp ON gp.entity_id=eg.gig_id WHERE eg.event_id=e.id AND gp.promoter_id=?))
		UNION ALL
		SELECT 'edition', ed.id, ed.name, ed.slug, COALESCE(NULLIF(ed.image, ''), f.image), DATE_FORMAT(ed.date_start, '%Y-%m-%d'), DATE_FORMAT(COALESCE(ed.date_end, ed.date_start), '%Y-%m-%d'), v.name, c.name
		FROM edition ed INNER JOIN festival f ON f.id=ed.festival_id LEFT JOIN venue v ON v.id=ed.venue_id LEFT JOIN city c ON c.id=ed.city_id
		WHERE EXISTS (SELECT 1 FROM edition_promoter ep WHERE ep.entity_id=ed.id AND ep.promoter_id=?)
		OR EXISTS (SELECT 1 FROM festival_promoter fp WHERE fp.entity_id=f.id AND fp.promoter_id=?)
		OR EXISTS (SELECT 1 FROM edition_event ee INNER JOIN event_promoter ep ON ep.entity_id=ee.event_id WHERE ee.edition_id=ed.id AND ep.promoter_id=?)
		OR EXISTS (SELECT 1 FROM edition_event ee INNER JOIN event_gig eg ON eg.event_id=ee.event_id INNER JOIN gig_promoter gp ON gp.entity_id=eg.gig_id WHERE ee.edition_id=ed.id AND gp.promoter_id=?)
		UNION ALL
		SELECT 'festival', f.id, f.name, f.slug, f.image, NULL, NULL, NULL, NULL
		FROM festival f WHERE NOT EXISTS (SELECT 1 FROM edition ed WHERE ed.festival_id=f.id)
		AND EXISTS (SELECT 1 FROM festival_promoter fp WHERE fp.entity_id=f.id AND fp.promoter_id=?)
	) agenda WHERE ${past ? 'date_end < CURDATE()' : '(date_end >= CURDATE() OR date_end IS NULL)'}
	ORDER BY date IS NULL, date ${past ? 'DESC' : 'ASC'}, name, entity_type, id LIMIT 13 OFFSET ${(pageNumber - 1) * 12}`, Array(8).fill(promoterId));
	return { data: rows.slice(0, 12), hasMore: rows.length > 12, page: pageNumber };
}
module.exports = { list, get, save, details, saveDetails, agenda };
