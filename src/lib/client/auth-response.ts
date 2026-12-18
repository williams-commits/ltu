export async function readJsonObjectResponse(response: Response, action: string): Promise<Record<string, unknown>> {
  const body = await response.text();
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    const responseKind = body.trim() ? "invalid" : "empty";
    throw new Error(`${action} returned an ${responseKind} response (HTTP ${response.status}).`);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error(`${action} returned an invalid response (HTTP ${response.status}).`);
  }
  return payload as Record<string, unknown>;
}
