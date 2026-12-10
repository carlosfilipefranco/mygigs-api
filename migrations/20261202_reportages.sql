CREATE TABLE IF NOT EXISTS reportage (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(250) NOT NULL,
    slug VARCHAR(255) NOT NULL,
    summary TEXT NOT NULL,
    body MEDIUMTEXT NOT NULL,
    publisher VARCHAR(200) NOT NULL DEFAULT '',
    text_authors VARCHAR(1000) NOT NULL DEFAULT '',
    source_url VARCHAR(2048) NOT NULL DEFAULT '',
    source_profile_url VARCHAR(2048) NOT NULL DEFAULT '',
    source_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
    original_published_date DATE NULL,
    authorization_confirmed TINYINT(1) NOT NULL DEFAULT 0,
    permission_notes TEXT NOT NULL,
    status ENUM('draft', 'published') NOT NULL DEFAULT 'draft',
    version INT NOT NULL DEFAULT 1,
    created_by INT NULL,
    updated_by INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    published_at DATETIME NULL,
    UNIQUE KEY reportage_source_key (source_key),
    KEY reportage_publication_idx (status, published_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reportage_photo (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    reportage_id INT NOT NULL,
    url VARCHAR(2048) NOT NULL,
    credit VARCHAR(1000) NOT NULL DEFAULT '',
    caption TEXT NOT NULL,
    alt VARCHAR(500) NOT NULL DEFAULT '',
    sort_order INT NOT NULL DEFAULT 0,
    KEY reportage_photo_order_idx (reportage_id, sort_order, id),
    CONSTRAINT reportage_photo_reportage_fk FOREIGN KEY (reportage_id) REFERENCES reportage (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reportage_gig (
    reportage_id INT NOT NULL,
    gig_id INT NOT NULL,
    PRIMARY KEY (reportage_id, gig_id),
    KEY reportage_gig_idx (gig_id, reportage_id),
    CONSTRAINT reportage_gig_reportage_fk FOREIGN KEY (reportage_id) REFERENCES reportage (id) ON DELETE CASCADE,
    CONSTRAINT reportage_gig_gig_fk FOREIGN KEY (gig_id) REFERENCES gig (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
