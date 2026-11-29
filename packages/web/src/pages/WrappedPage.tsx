// /wrapped/:year — replay your own Wrapped (and /wrapped/:year/group, the
// group's chapter alone). The story takes the whole screen; closing it goes
// back to wherever the member came from.

import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { WrappedExperience } from "../components/wrapped/WrappedExperience.tsx";
import { useCurrentUser } from "../hooks/useCurrentUser.ts";

export default function WrappedPage() {
  const { year } = useParams<{ year: string }>();
  const navigate = useNavigate();
  const { user } = useCurrentUser();
  const group = useLocation().pathname.endsWith("/group");
  const y = Number(year);
  const close = () => {
    if (window.history.state && window.history.state.idx > 0) navigate(-1);
    else navigate(user ? `/u/${user.id}` : "/", { replace: true });
  };
  if (!Number.isInteger(y)) return <Navigate to="/" replace />;
  return <WrappedExperience year={y} group={group} onClose={close} />;
}
