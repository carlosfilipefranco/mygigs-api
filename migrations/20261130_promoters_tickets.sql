CREATE TABLE IF NOT EXISTS promoter (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    slug VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    image VARCHAR(2048) NOT NULL DEFAULT '',
    city VARCHAR(200) NOT NULL DEFAULT '',
    email VARCHAR(254) NOT NULL DEFAULT '',
    website VARCHAR(2048) NOT NULL DEFAULT '',
    social_links JSON NOT NULL,
    KEY promoter_name_idx (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS gig_public_details (
    entity_id INT NOT NULL PRIMARY KEY,
    ticket_links JSON NOT NULL,
    CONSTRAINT gig_public_details_fk FOREIGN KEY (entity_id) REFERENCES gig (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS gig_promoter (
    entity_id INT NOT NULL,
    promoter_id INT NOT NULL,
    PRIMARY KEY (entity_id, promoter_id),
    KEY gig_promoter_idx (promoter_id, entity_id),
    CONSTRAINT gig_promoter_entity_fk FOREIGN KEY (entity_id) REFERENCES gig (id) ON DELETE CASCADE,
    CONSTRAINT gig_promoter_promoter_fk FOREIGN KEY (promoter_id) REFERENCES promoter (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS event_public_details (
    entity_id INT NOT NULL PRIMARY KEY,
    ticket_links JSON NOT NULL,
    CONSTRAINT event_public_details_fk FOREIGN KEY (entity_id) REFERENCES event (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS event_promoter (
    entity_id INT NOT NULL,
    promoter_id INT NOT NULL,
    PRIMARY KEY (entity_id, promoter_id),
    KEY event_promoter_idx (promoter_id, entity_id),
    CONSTRAINT event_promoter_entity_fk FOREIGN KEY (entity_id) REFERENCES event (id) ON DELETE CASCADE,
    CONSTRAINT event_promoter_promoter_fk FOREIGN KEY (promoter_id) REFERENCES promoter (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS edition_public_details (
    entity_id INT NOT NULL PRIMARY KEY,
    ticket_links JSON NOT NULL,
    CONSTRAINT edition_public_details_fk FOREIGN KEY (entity_id) REFERENCES edition (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS edition_promoter (
    entity_id INT NOT NULL,
    promoter_id INT NOT NULL,
    PRIMARY KEY (entity_id, promoter_id),
    KEY edition_promoter_idx (promoter_id, entity_id),
    CONSTRAINT edition_promoter_entity_fk FOREIGN KEY (entity_id) REFERENCES edition (id) ON DELETE CASCADE,
    CONSTRAINT edition_promoter_promoter_fk FOREIGN KEY (promoter_id) REFERENCES promoter (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS festival_public_details (
    entity_id INT NOT NULL PRIMARY KEY,
    ticket_links JSON NOT NULL,
    CONSTRAINT festival_public_details_fk FOREIGN KEY (entity_id) REFERENCES festival (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS festival_promoter (
    entity_id INT NOT NULL,
    promoter_id INT NOT NULL,
    PRIMARY KEY (entity_id, promoter_id),
    KEY festival_promoter_idx (promoter_id, entity_id),
    CONSTRAINT festival_promoter_entity_fk FOREIGN KEY (entity_id) REFERENCES festival (id) ON DELETE CASCADE,
    CONSTRAINT festival_promoter_promoter_fk FOREIGN KEY (promoter_id) REFERENCES promoter (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
