const db = require("./db");
const { festivalName } = require("./concertFestival");

const lisbonDate = new Intl.DateTimeFormat("en-CA", {
	timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit"
});
const pageSize = 3;

async function getMemories(userId, page = 1) {
	const pageNumber = Number(page);
	if (!Number.isSafeInteger(pageNumber) || pageNumber < 1 || pageNumber > 100000) {
		throw Object.assign(new Error("Página inválida."), { statusCode: 400 });
	}
	const parts = Object.fromEntries(lisbonDate.formatToParts(new Date()).map(part => [part.type, part.value]));
	const date = `${parts.year}-${parts.month}-${parts.day}`;
	// Só datas exatas e presenças pessoais: não inferir o dia a partir de uma edição.
	const rows = await db.query(`SELECT g.id, DATE_FORMAT(g.date, '%Y-%m-%d') AS date,
		? - YEAR(g.date) AS years_ago, a.name AS artist, a.image AS image,
		${festivalName("g.id")} AS festival_name, COALESCE(va.name, v.name) AS venue, c.name AS city,
		(SELECT gm.url FROM gig_media gm WHERE gm.gig_id = g.id AND gm.user_id = ug.user_id
			AND gm.type = 'image' AND TRIM(gm.url) <> '' ORDER BY gm.id DESC LIMIT 1) AS photo_url
		FROM user_gig ug
		INNER JOIN gig g ON g.id = ug.gig_id
		INNER JOIN artist a ON a.id = g.artist_id
		LEFT JOIN venue v ON v.id = g.venue_id
		LEFT JOIN venue_alias va ON va.id = g.venue_alias_id AND va.venue_id = g.venue_id
		LEFT JOIN city c ON c.id = g.city_id
		WHERE ug.user_id = ? AND ug.status = 'going' AND g.type = 1
			AND g.date < ? AND MONTH(g.date) = ? AND DAYOFMONTH(g.date) = ?
		ORDER BY g.date DESC, g.id DESC
		LIMIT ${pageSize + 1} OFFSET ${(pageNumber - 1) * pageSize}`,
	[Number(parts.year), userId, `${parts.year}-01-01`, Number(parts.month), Number(parts.day)]);
	return {
		date, data: rows.slice(0, pageSize).map(row => ({ ...row, years_ago: Number(row.years_ago) })),
		hasMore: rows.length > pageSize, page: pageNumber
	};
}

module.exports = { getMemories };
