import { redirect } from "next/navigation";

// proxy.ts routes signed-in users from "/" to /m or /dashboard; anyone reaching this page is signed out.
export default function Home() {
  redirect("/login");
}
