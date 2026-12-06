import { OrganizePart } from './organize.js';
/** Store 只负责把各域串起来，并做一次启动播种。 */
export class Store extends OrganizePart {
  constructor(dbPath: string) {
    super(dbPath);
    this.seedArtists();
    this.seedTags();
  }
}

export * from './types.js';
