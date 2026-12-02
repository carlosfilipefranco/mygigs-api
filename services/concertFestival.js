// Resolve the festival through the stored concert → event → edition association.
// A scalar expression preserves the number and order of rows in each listing.
function festivalName(gigId = "gig.id") {
	return `(SELECT COALESCE(NULLIF(TRIM(cf.name), ''), NULLIF(TRIM(ce.name), ''))
		FROM event_gig cg INNER JOIN edition_event cx ON cx.event_id = cg.event_id
		INNER JOIN edition ce ON ce.id = cx.edition_id INNER JOIN festival cf ON cf.id = ce.festival_id
		WHERE cg.gig_id = ${gigId} ORDER BY ce.id, cg.event_id LIMIT 1)`;
}

module.exports = { festivalName };
