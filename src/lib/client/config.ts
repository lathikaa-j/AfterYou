export function isMockApiEnabled(): boolean {
  const requested = process.env.NEXT_PUBLIC_USE_MOCK_API === "true";
  if (requested && process.env.NODE_ENV === "production") throw new Error("Mock API is disabled in production");
  return requested;
}
