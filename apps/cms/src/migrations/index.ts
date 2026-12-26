import * as migration_20261102_160313_initial from './20261102_160313_initial';
import * as migration_20261102_182917_media_sizes_ready from './20261102_182917_media_sizes_ready';
import * as migration_20261102_184857_drop_wordpress_fields from './20261102_184857_drop_wordpress_fields';
import * as migration_20261216_051000_posts_status_published_idx from './20261216_051000_posts_status_published_idx';
import * as migration_20261216_051702_redirects_404_monitor from './20261216_051702_redirects_404_monitor';
import * as migration_20261226_153213_cost_indexes from './20261226_153213_cost_indexes';

export const migrations = [
  {
    up: migration_20261102_160313_initial.up,
    down: migration_20261102_160313_initial.down,
    name: '20261102_160313_initial',
  },
  {
    up: migration_20261102_182917_media_sizes_ready.up,
    down: migration_20261102_182917_media_sizes_ready.down,
    name: '20261102_182917_media_sizes_ready',
  },
  {
    up: migration_20261102_184857_drop_wordpress_fields.up,
    down: migration_20261102_184857_drop_wordpress_fields.down,
    name: '20261102_184857_drop_wordpress_fields',
  },
  {
    up: migration_20261216_051000_posts_status_published_idx.up,
    down: migration_20261216_051000_posts_status_published_idx.down,
    name: '20261216_051000_posts_status_published_idx',
  },
  {
    up: migration_20261216_051702_redirects_404_monitor.up,
    down: migration_20261216_051702_redirects_404_monitor.down,
    name: '20261216_051702_redirects_404_monitor',
  },
  {
    up: migration_20261226_153213_cost_indexes.up,
    down: migration_20261226_153213_cost_indexes.down,
    name: '20261226_153213_cost_indexes'
  },
];
