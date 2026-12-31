const CDN = 'https://cdn.cloudflare.steamstatic.com/steam/apps';
/** Steam's own cover, for when the address Vestigo has no longer answers. */
export const portrait = (app: number) => `${CDN}/${app}/library_600x900.jpg`;
/** 231 by 87, about 4 KB. */
export const capsule = (app: number) => `${CDN}/${app}/capsule_231x87.jpg`;
export const hero = (app: number) => `${CDN}/${app}/library_hero.jpg`;
