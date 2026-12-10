const { festivalName } = require("./concertFestival");
const db = require('./db');
const {sql: excerptSql, excerpt} = require('./editorialExcerpt');
const { buildReviewQuery, articleKeySql } = require('./gigReviews');
const { catalogFilter, gigDates } = require('./catalogFilters');

// Both formats share one catalogue. Drafts are available only to the admin selector.
function reportageQuery({ type = 1, geography = {}, search = '', target = null, includeDrafts = false } = {}) {
    const geo = catalogFilter(geography, 'g.city_id', ...gigDates('g'));
    const filters = ['g.type = ?'], params = [Number(type)];
    if (!includeDrafts) filters.push("r.status = 'published'");
    if (target) { filters.push('r.id = ?'); params.push(target); }
    if (search) { filters.push('(r.title LIKE ? OR r.publisher LIKE ? OR r.text_authors LIKE ? OR a.name LIKE ? OR v.name LIKE ? OR c.name LIKE ?)'); params.push(...Array(6).fill(`%${search}%`)); }
    params.push(...geo.params);
    return { sql: `SELECT * FROM (
        SELECT 'reportage' kind,r.id,g.id gig_id,g.id reference_gig_id,r.source_url COLLATE utf8mb4_unicode_ci url,r.slug,r.title,r.publisher,r.text_authors,
            ${excerptSql} description,r.status publication_status,
            DATE_FORMAT(r.original_published_date,'%Y-%m-%d') original_published_date,
            DATE_FORMAT(g.date,'%Y-%m-%d') date,a.name artist,a.image artist_image,
            ${festivalName("g.id")} festival_name,COALESCE(va.name,v.name) venue,c.name city,
            (SELECT p.url FROM reportage_photo p WHERE p.reportage_id=r.id ORDER BY p.sort_order,p.id LIMIT 1) image,
            (SELECT p.credit FROM reportage_photo p WHERE p.reportage_id=r.id ORDER BY p.sort_order,p.id LIMIT 1) photo_credit,
            ${articleKeySql('r.source_url')} article_key,
            ROW_NUMBER() OVER (PARTITION BY r.id ORDER BY g.date DESC,g.id DESC) reportage_rank
        FROM reportage r JOIN reportage_gig rg ON rg.reportage_id=r.id JOIN gig g ON g.id=rg.gig_id JOIN artist a ON a.id=g.artist_id
        LEFT JOIN venue v ON v.id=g.venue_id LEFT JOIN venue_alias va ON va.id=g.venue_alias_id AND va.venue_id=v.id
        LEFT JOIN city c ON c.id=g.city_id WHERE ${filters.join(' AND ')}${geo.clause}
    ) reportages WHERE reportage_rank=1`, params };
}

async function list(input = {}, { includeDrafts = false, size = 20, search = '', offset = null } = {}) {
    const type = Number(input.type || 1), page = Number(input.page || 1);
    if (![1,2].includes(type)) throw Object.assign(new Error('Tipo de espetáculo inválido.'),{statusCode:400});
    if (!Number.isSafeInteger(page) || page<1 || page>100000) throw Object.assign(new Error('Página inválida.'),{statusCode:400});
    const external = buildReviewQuery({type,geography:input,search,paginate:false});
    const native = reportageQuery({type,geography:input,search,includeDrafts});
    const fields = 'kind,id,gig_id,reference_gig_id,url,slug,title,publisher,text_authors,description,publication_status,original_published_date,date,artist,artist_image,festival_name,venue,city,image,photo_credit,article_key,user_public_id,user_name';
    const rows = await db.query(`WITH external_articles AS (${external.sql}), native_articles AS (${native.sql}), combined AS (
        SELECT kind,id,gig_id,reference_gig_id,url,slug,title,publisher,text_authors,description,publication_status,original_published_date,date,artist,artist_image,festival_name,venue,city,image,photo_credit,article_key,NULL user_public_id,NULL user_name FROM native_articles
        UNION ALL
        SELECT 'review',id,gig_id,reference_gig_id,url COLLATE utf8mb4_unicode_ci,NULL,NULL,NULL,NULL,NULL,NULL,NULL,date,artist,artist_image,festival_name,venue,city,NULL,NULL,article_key,user_public_id,user_name
        FROM external_articles e WHERE NOT EXISTS (SELECT 1 FROM native_articles n WHERE n.article_key=e.article_key)
    ) SELECT ${fields} FROM combined ORDER BY date DESC,(kind='reportage') DESC,id DESC LIMIT ${size+1} OFFSET ${offset === null ? (page-1)*size : offset}`,[...external.params,...native.params]);
    return {data:rows.slice(0,size).map(row => row.kind === 'reportage' ? {...row,description:excerpt(row.description)} : row),hasMore:rows.length>size,page};
}
module.exports = {list,reportageQuery};
