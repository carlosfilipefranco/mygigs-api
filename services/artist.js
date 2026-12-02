const { festivalName } = require("./concertFestival");
const { editionDate } = require("./concertDates");
const db = require("./db");
const helper = require("../helper");
const config = require("../config");
const { resolveEntityIdByIdentifier, buildUniqueSlug } = require("./slug");
const fetch = require("node-fetch");
const artistMetadata = require("./artistMetadata");
const lastFmKey = "aef314af1cb8fbe8e84aca457c5b70e8";
const fanartKey = "a9722f9e6e7aa1e040c0dd5d3d23e4e2";
const spotify_client_id = "adc9c5b33c7145a5b7b8967c9c7ba74e";
const spotify_client_secret = "918d3fc1370245e8bbc151318ccbff2f";
var spotifyKey = "";

async function getMultiple(page = 1, search = null, type = 1) {
	const offset = helper.getOffset(page, config.listPerPage);
	let searchQuery = `WHERE type=${type}`;
	if (search) {
		searchQuery = `WHERE LOWER(artist.name) LIKE '%${search}%' AND type=${type}`;
	}
	const rows = await db.query(`SELECT id, name, image, slug FROM artist ${searchQuery} ORDER BY name LIMIT ${offset},${config.listPerPage}`);
	const data = helper.emptyOrRows(rows);

	let count = rows.length;
	if (!search) {
		let row = await db.query(`SELECT COUNT(*) as count FROM artist WHERE type=${type}`);
		count = row[0].count;
	}

	const meta = { page, count };

	return {
		data,
		meta
	};
}

async function get(id, userId = null) {
	const resolvedId = await resolveEntityIdByIdentifier(db, "artist", id);
	if (!resolvedId) {
		return null;
	}

	let result = await db.query(`SELECT id, name, image, mbid, type, slug FROM artist WHERE id=? LIMIT 1`, [resolvedId]);
	if (result.length) {
		result = result[0];
		const userGigSelect = userId ? ", user_gig.status AS user_gig_status, user_gig.favorite AS user_gig_favorite" : "";
		const userGigJoin = userId ? "LEFT JOIN user_gig ON user_gig.gig_id = gig.id AND user_gig.user_id = ?" : "";
		const gigParams = userId ? [userId, result.id] : [result.id];
		const gigs = await db.query(
			`SELECT gig.id, ${festivalName()} AS festival_name, event.id as event_id, event.name as event_name, event.slug as event_slug, gig.date, ${editionDate()} AS edition_date_start, ${editionDate("gig", "date_end")} AS edition_date_end, artist.name as artist, artist.image, COALESCE((SELECT vn.name FROM venue_alias vn WHERE vn.id = gig.venue_alias_id AND vn.venue_id = venue.id), venue.name) as venue, city.name as city, city.country_code${userGigSelect}
			FROM gig
			INNER JOIN artist ON gig.artist_id = artist.id
			INNER JOIN venue ON gig.venue_id = venue.id
			INNER JOIN city ON gig.city_id = city.id
			LEFT JOIN event_gig ON event_gig.gig_id = gig.id
			LEFT JOIN event ON event.id = event_gig.event_id
			${userGigJoin}
			WHERE gig.artist_id = ?
			ORDER by gig.date DESC`,
			gigParams
		);

		const songs = userId
			? await db.query(
				`
				SELECT song.id, song.name, COUNT(DISTINCT setlist.id) AS appearances
				FROM song
				INNER JOIN setlist_song ON song.id = setlist_song.song_id
				INNER JOIN setlist ON setlist_song.setlist_id = setlist.id
				INNER JOIN gig ON gig.id = setlist.gig_id
				INNER JOIN user_gig ON user_gig.gig_id = gig.id
				WHERE song.artist_id = ?
				  AND user_gig.user_id = ?
				  AND user_gig.status = 'going'
				  AND gig.date < CURDATE()
				GROUP BY song.id, song.name
				ORDER BY appearances DESC, song.name ASC
				`,
				[result.id, userId]
			)
			: [];

		result["songs"] = songs;

		if (result.type == "1") {
			result.biography = await artistMetadata.get(result, process.env.LASTFM_API_KEY || lastFmKey);
			result.body = artistMetadata.legacyBody(result, result.biography);
		}
		result["gigs"] = gigs.map((gig) => ({
			...gig,
			user_gig: {
				status: gig.user_gig_status || "not_going",
				favorite: !!gig.user_gig_favorite
			}
		}));
	} else {
		result = null;
	}

	return result;
}

async function refreshBiography(id) {
	const resolvedId = await resolveEntityIdByIdentifier(db, "artist", id);
	const rows = resolvedId ? await db.query("SELECT id, name, mbid, type FROM artist WHERE id = ? LIMIT 1", [resolvedId]) : [];
	const artist = rows[0];
	if (!artist) throw Object.assign(new Error("Artista não encontrado."), { statusCode: 404 });
	if (Number(artist.type) !== 1) throw Object.assign(new Error("A biografia do Last.fm só está disponível para artistas de música."), { statusCode: 400 });
	const biography = await artistMetadata.refresh(artist, process.env.LASTFM_API_KEY || lastFmKey, true);
	return { biography, body: artistMetadata.legacyBody(artist, biography) };
}

async function updateSpotifyImage(id) {
	let result = await db.query(`SELECT id, name, image, mbid, type FROM artist WHERE id=${id}`);
	if (result.length) {
		result = result[0];
		let headers = {
			"Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"
		};
		const spotifyToken = await fetch(`https://accounts.spotify.com/api/token`, { method: "POST", headers, body: `grant_type=client_credentials&client_id=${spotify_client_id}&client_secret=${spotify_client_secret}` });
		if (spotifyToken.status == 200) {
			let json = await spotifyToken.json();
			spotifyKey = json.access_token;
			headers["Authorization"] = `Bearer ${spotifyKey}`;
			const spotify = await fetch(`https://api.spotify.com/v1/search?q=${result.name}&type=artist`, { headers });
			if (spotify.status === 200) {
				let spotifyJson = await spotify.json();

				try {
					if (typeof spotifyJson.artists.items[0].images[0].url != "undefined") {
						const image = spotifyJson.artists.items[0].images[0].url;
						result["image"] = image;
						await db.query(`UPDATE artist SET image="${image}" WHERE id=${id}`);
					}
				} catch {}
			}
		}
	} else {
		result = null;
	}
	return result;
}

async function create(artist) {
	const rows = await db.query(`SELECT id FROM artist WHERE name="${artist.name}"`);
	var result;
	const slug = await buildUniqueSlug(db, "artist", artist?.name, rows?.[0]?.id || null);

	if (rows.length) {
		const id = rows[0].id;
		result = await db.query(`UPDATE artist SET name="${artist.name}", image="${artist.image}", mbid="${artist.mbid}", slug="${slug}" WHERE id=${id}`);
	} else {
		result = await db.query(`INSERT INTO artist (name, image, mbid, type, slug)  VALUES  ("${artist.name}", "${artist.image}", "${artist.mbid}", "${artist.type}", "${slug}")`);
	}

	let message = "Error in creating Artist";

	if (result.affectedRows) {
		message = "Artist created successfully";
	}

	return { message };
}

async function createBulk(payload) {
	const artists = (Array.isArray(payload) ? payload : payload.artists || []).map((artist) => (artist || "").toString().trim()).filter(Boolean);
	const type = Array.isArray(payload) ? 1 : payload.type || 1;

	for (const artist of artists) {
		const rows = await db.query(`SELECT id FROM artist WHERE name=?`, [artist]);
		const slug = await buildUniqueSlug(db, "artist", artist, rows?.[0]?.id || null);

		if (rows.length) {
			const id = rows[0].id;
			await db.query(`UPDATE artist SET name=?, slug=? WHERE id=?`, [artist, slug, id]);
		} else {
			await db.query(`INSERT INTO artist (name, type, slug) VALUES (?, ?, ?)`, [artist, type, slug]);
		}
	}

	let message = "Artists created successfully";

	return { message };
}

async function update(id, artist) {
	const resolvedId = await resolveEntityIdByIdentifier(db, "artist", id);
	if (!resolvedId) {
		return { message: "Artist not found" };
	}

	const slug = await buildUniqueSlug(db, "artist", artist?.name, resolvedId);
	const result = await db.query(`UPDATE artist SET name="${artist.name}", image="${artist.image}", slug="${slug}" WHERE id=${resolvedId}`);

	let message = "Error in updating Artist";

	if (result.affectedRows) {
		message = "Artist updated successfully";
	}

	return { message };
}

async function remove(id) {
	const resolvedId = await resolveEntityIdByIdentifier(db, "artist", id);
	if (!resolvedId) {
		return { message: "Artist not found" };
	}

	const result = await db.query(`DELETE FROM artist WHERE id=${resolvedId}`);

	let message = "Error in deleting Artist";

	if (result.affectedRows) {
		message = "Artist deleted successfully";
	}

	return { message };
}

module.exports = {
	getMultiple,
	get,
	create,
	update,
	remove,
	createBulk,
	refreshBiography,
	updateSpotifyImage
};
