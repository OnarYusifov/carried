export interface PublicAuthUser {
  id: string;
  handle: string;
  role?: "tester" | "reviewer" | "admin";
}
