export const APP_BASE_PATH = "/mem";

export function appPath(path: string): string {
  return `${APP_BASE_PATH}${path}`;
}
