const { festivalName } = require("./concertFestival");
const crypto = require('node:crypto');
const db = require('./db');
const {sql: excerptSql, excerpt} = require('./editorialExcerpt');
const { extractNumericId, slugify } = require('./slug');
const { normalizeUrl } = require('./reviewPreview');
const fail = (message, statusCode = 400) => { throw Object.assign(new Error(message), { statusCode }); };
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
    try { return normalizeUrl(result).href; } catch { fail('Usa uma ligação pública HTTP ou HTTPS válida.'); }
}
function sourceKey(value) {
    if (!value) return null;
    const u = new URL(value); u.hostname = u.hostname.replace(/^www\./, ''); u.hash = '';
    for (const key of [...u.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$)/i.test(key) || (u.hostname === 'instagram.com' && key === 'img_index')) u.searchParams.delete(key);
    if (u.hostname === 'instagram.com') {u.search = ''; u.protocol = 'https:';}
    u.pathname = u.pathname.replace(/\/+$/, '') || '/';
    return crypto.createHash('sha256').update(u.href).digest('hex');
}
function date(value) {
    if (!value) return null;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value+'T12:00:00Z')) || new Date(value+'T12:00:00Z').toISOString().slice(0,10) !== value) fail('Data inválida.');
    return value;
}
function gigIds(value) {
    if (!Array.isArray(value) || value.length > 200 || value.some(n => !Number.isSafeInteger(n) || n <= 0)) fail('Escolhe até 200 concertos válidos.');
    return [...new Set(value)].sort((a,b) => a-b);
}
function validate(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) fail('Dados inválidos.');
    if (!['draft','published'].includes(body.status)) fail('Estado inválido.');
    if (typeof body.authorization_confirmed !== 'boolean') fail('Confirma o estado da autorização.');
    const result = {
        title: text(body.title,250,true), summary: text(body.summary,2000), body: text(body.body,200000),
        publisher: text(body.publisher,200), text_authors: text(body.text_authors,1000), source_url: url(body.source_url),
        source_profile_url: url(body.source_profile_url), original_published_date: date(body.original_published_date),
        authorization_confirmed: body.authorization_confirmed, permission_notes: text(body.permission_notes,10000),
        status: body.status, gig_ids: gigIds(body.gig_ids || [])
    };
    if (!Array.isArray(body.photos) || body.photos.length > 80) fail('Podes adicionar até 80 fotografias.');
    result.photos = body.photos.map(photo => {
        if (!photo || typeof photo !== 'object') fail('Fotografia inválida.');
        const image = url(photo.url); if (!image) fail('Escolhe a imagem de cada fotografia.');
        return { url:image, credit:text(photo.credit,1000), caption:text(photo.caption,2000), alt:text(photo.alt,500) || result.title };
    });
    if (new Set(result.photos.map(p => p.url)).size !== result.photos.length) fail('Há fotografias repetidas.');
    if (result.status === 'published') {
        if (!result.body || !result.publisher || !result.text_authors || !result.source_url || !result.source_profile_url || !result.gig_ids.length) fail('Para publicar, preenche o texto, o meio, os autores, as ligações à publicação e ao perfil de origem e associa pelo menos um concerto.');
        if (!result.authorization_confirmed || !result.permission_notes) fail('Regista a autorização para publicar o texto e as fotografias.');
        if (result.photos.some(photo => !photo.credit)) fail('Indica os autores de todas as fotografias antes de publicar.');
    }
    return result;
}
const summaryFields = `r.id,r.title,r.slug,r.summary,${excerptSql} excerpt,r.publisher,r.text_authors,r.source_url,r.source_profile_url,r.status,r.version,
    DATE_FORMAT(r.published_at,'%Y-%m-%dT%H:%i:%sZ') published_at,
    (SELECT rp.url FROM reportage_photo rp WHERE rp.reportage_id=r.id ORDER BY rp.sort_order,rp.id LIMIT 1) image`;
function page(value) { const n=Number(value || 1); if (!Number.isSafeInteger(n) || n<1 || n>100000) fail('Página inválida.'); return n; }
async function list({page: value=1, search='', admin=false, entityType=null, entityId=null}={}) {
    const number=page(value), term=text(search,200), filters=[],params=[];
    if (!admin) filters.push("r.status='published'");
    if (term) { filters.push('(r.title LIKE ? OR r.publisher LIKE ? OR r.text_authors LIKE ?)'); params.push(...Array(3).fill(`%${term}%`)); }
    if (entityType) {
        const entity=id(entityId);
        const contexts={
            gig:'SELECT rg.reportage_id FROM reportage_gig rg WHERE rg.gig_id=?',
            event:'SELECT rg.reportage_id FROM reportage_gig rg JOIN event_gig eg ON eg.gig_id=rg.gig_id WHERE eg.event_id=?',
            edition:'SELECT rg.reportage_id FROM reportage_gig rg JOIN event_gig eg ON eg.gig_id=rg.gig_id JOIN edition_event ee ON ee.event_id=eg.event_id WHERE ee.edition_id=?'
        };
        if (!Object.prototype.hasOwnProperty.call(contexts,entityType)) fail('Contexto inválido.');
        filters.push(`r.id IN (${contexts[entityType]})`); params.push(entity);
    }
    const rows=await db.query(`SELECT ${summaryFields} FROM reportage r ${filters.length?'WHERE '+filters.join(' AND '):''}
        ORDER BY ${admin?'r.updated_at':'r.published_at'} DESC,r.id DESC LIMIT 25 OFFSET ${(number-1)*24}`,params);
    return {data:rows.slice(0,24).map(row => ({...row,excerpt:excerpt(row.excerpt)})),hasMore:rows.length>24,page:number};
}
async function concerts(search='', ids=[]) {
    const term=text(search,200), selected=gigIds(ids);
    if (!selected.length && term.length<2) return [];
    const rows=await db.query(`SELECT g.id,a.name artist,${festivalName("g.id")} festival_name,COALESCE(va.name,v.name) venue,c.name city,DATE_FORMAT(g.date,'%Y-%m-%d') date
        FROM gig g JOIN artist a ON a.id=g.artist_id LEFT JOIN venue v ON v.id=g.venue_id
        LEFT JOIN venue_alias va ON va.id=g.venue_alias_id AND va.venue_id=v.id LEFT JOIN city c ON c.id=g.city_id
        WHERE ${selected.length?`g.id IN (${selected.map(()=>'?').join(',')})`:'(a.name LIKE ? OR v.name LIKE ? OR c.name LIKE ?)'}
        ORDER BY g.date DESC,g.id DESC LIMIT ${selected.length?200:30}`,selected.length?selected:Array(3).fill(`%${term}%`));
    return rows;
}
async function get(identifier, admin=false, query=db.query) {
    const reportId=id(identifier);
    const rows=await query(`SELECT ${summaryFields},r.body,DATE_FORMAT(r.original_published_date,'%Y-%m-%d') original_published_date
        ${admin?',r.authorization_confirmed,r.permission_notes':''} FROM reportage r WHERE r.id=?${admin?'':" AND r.status='published'"}`,[reportId]);
    if (!rows.length) fail('Reportagem não encontrada.',404);
    const result=rows[0]; result.excerpt=excerpt(result.excerpt);
    result.photos=await query('SELECT id,url,credit,caption,alt,sort_order FROM reportage_photo WHERE reportage_id=? ORDER BY sort_order,id',[reportId]);
    result.concerts=await query(`SELECT g.id,a.name artist,${festivalName("g.id")} festival_name,COALESCE(va.name,v.name) venue,c.name city,DATE_FORMAT(g.date,'%Y-%m-%d') date
        FROM reportage_gig rg JOIN gig g ON g.id=rg.gig_id JOIN artist a ON a.id=g.artist_id LEFT JOIN venue v ON v.id=g.venue_id
        LEFT JOIN venue_alias va ON va.id=g.venue_alias_id AND va.venue_id=v.id LEFT JOIN city c ON c.id=g.city_id WHERE rg.reportage_id=? ORDER BY g.date,g.position,g.id`,[reportId]);
    if (admin) {result.authorization_confirmed=Boolean(result.authorization_confirmed);result.gig_ids=result.concerts.map(g=>g.id);}
    return result;
}
async function save(identifier, body, actorId) {
    const input=validate(body),reportId=identifier?id(identifier):null;
    if (reportId && (!Number.isSafeInteger(body.version) || body.version<1)) fail('Versão inválida. Reabre a reportagem.');
    try { return await db.transaction(async query=>{
        let report,old;
        if (reportId) {
            [old]=await query('SELECT id,version,published_at FROM reportage WHERE id=? FOR UPDATE',[reportId]);
            if (!old) fail('Reportagem não encontrada.',404);
            if (old.version!==body.version) fail('Esta reportagem foi alterada entretanto. Reabre-a antes de guardar.',409);
        }
        if (input.gig_ids.length) {
            const gigs=await query(`SELECT id FROM gig WHERE id IN (${input.gig_ids.map(()=>'?').join(',')}) FOR UPDATE`,input.gig_ids);
            if (gigs.length!==input.gig_ids.length) fail('Um dos concertos já não existe.');
        }
        const values=[input.title,slugify(input.title)||'reportagem',input.summary,input.body,input.publisher,input.text_authors,
            input.source_url,input.source_profile_url,sourceKey(input.source_url),input.original_published_date,
            input.authorization_confirmed?1:0,input.permission_notes,input.status,actorId || null];
        if (reportId) {
            await query(`UPDATE reportage SET title=?,slug=?,summary=?,body=?,publisher=?,text_authors=?,source_url=?,source_profile_url=?,source_key=?,
                original_published_date=?,authorization_confirmed=?,permission_notes=?,status=?,updated_by=?,version=version+1,
                published_at=CASE WHEN ?='published' THEN COALESCE(published_at,UTC_TIMESTAMP()) ELSE published_at END WHERE id=?`,[...values,input.status,reportId]);
            report=reportId;
        } else {
            report=(await query(`INSERT INTO reportage (title,slug,summary,body,publisher,text_authors,source_url,source_profile_url,source_key,
                original_published_date,authorization_confirmed,permission_notes,status,updated_by,created_by,published_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,CASE WHEN ?='published' THEN UTC_TIMESTAMP() ELSE NULL END)`,[...values,actorId || null,input.status])).insertId;
        }
        await query('DELETE FROM reportage_photo WHERE reportage_id=?',[report]);
        for (let i=0;i<input.photos.length;i++) {const p=input.photos[i];await query('INSERT INTO reportage_photo (reportage_id,url,credit,caption,alt,sort_order) VALUES (?,?,?,?,?,?)',[report,p.url,p.credit,p.caption,p.alt,i]);}
        await query('DELETE FROM reportage_gig WHERE reportage_id=?',[report]);
        for (const gig of input.gig_ids) await query('INSERT INTO reportage_gig (reportage_id,gig_id) VALUES (?,?)',[report,gig]);
        return get(report,true,query);
    }); } catch(error) {if(error.code==='ER_DUP_ENTRY') fail('Já existe uma reportagem com esta publicação de origem.',409);throw error;}
}
module.exports={list,get,save,concerts};
