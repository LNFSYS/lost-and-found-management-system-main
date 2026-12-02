ALTER TABLE posts ADD COLUMN lost_found_end_at DATETIME NULL AFTER lost_found_at;

CREATE TABLE post_transit_locations (
  id CHAR(36) PRIMARY KEY,
  post_id CHAR(36) NOT NULL,
  area_id CHAR(36) NULL,
  building_id CHAR(36) NULL,
  room_text VARCHAR(100) NULL,
  custom_location VARCHAR(255) NULL,
  time_estimate_text VARCHAR(100) NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_post_transit_post FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
  CONSTRAINT fk_post_transit_area FOREIGN KEY (area_id) REFERENCES campus_areas(id) ON DELETE SET NULL,
  CONSTRAINT fk_post_transit_building FOREIGN KEY (building_id) REFERENCES campus_buildings(id) ON DELETE SET NULL,
  KEY idx_post_transit_post (post_id),
  KEY idx_post_transit_building (building_id),
  KEY idx_post_transit_area (area_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
