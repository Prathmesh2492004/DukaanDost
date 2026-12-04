import { Link } from "react-router-dom";
import { Lock } from "lucide-react";
import { useAuth } from "../context/AuthContext";

// wraps a page: shows it only to people with one of the given permissions
export default function Allowed({ perm, owner = false, children }) {
  const { can, isOwner } = useAuth();
  const ok = owner ? isOwner : can(...[].concat(perm));
  if (ok) return children;
  return (
    <div className="card max-w-md mx-auto mt-16 text-center py-10">
      <Lock className="mx-auto text-gray-300 mb-3" size={36} />
      <h1 className="text-lg font-semibold">You don't have access to this page</h1>
      <p className="text-sm text-gray-500 mt-1">Ask the shop owner if you need it.</p>
      <Link to="/" className="btn mt-4">Go back</Link>
    </div>
  );
}
