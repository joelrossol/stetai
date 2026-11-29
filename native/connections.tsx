import { useEffect, useState } from "react";
import { current } from "./current";
import { host, type Desktop } from "./host";

/** Settings > Connections, for the installed app. There are no keys or tokens to manage. */
export function Connections() {
  const { claude, studio } = current();
  const [desktop, setDesktop] = useState<Desktop | null>(null);
  const [access, setAccess] = useState("");
  useEffect(() => {
    void host().then(async ({ desktop: d }) => {
      setDesktop(d);
      setAccess((await d?.permissions?.state("full-access").catch(() => "")) ?? "");
    });
  }, []);
  const row = (on: boolean, name: string, text: React.ReactNode, more?: React.ReactNode) => (
    <div className="conn">
      <h3>
        <i className={on ? "on" : ""} /> {name}
      </h3>
      <p className="muted">{text}</p>
      {more}
    </div>
  );
  return (
    <div className="setb">
      {row(
        claude.ready,
        "Claude",
        claude.ready
          ? "Reviews, the report, letters and alternatives run on your own Claude plan. The first time you ask for one after opening Stet, Claude checks that it’s all right."
          : "Claude isn’t available in this window. Open Stet from the Claude app.",
      )}
      {row(
        claude.web && access !== "denied",
        "Web research",
        claude.web ? (
          <>
            Research and Find source use Claude Code on this Mac, signed in as you, to search and read the web. Running it needs
            “full access”, which Claude asks for the first time, and again after Stet is updated. Claude gets only your question,
            and can’t see your files.
            {access === "denied" && " You’ve turned this off."}
          </>
        ) : (
          "Research works in the installed app on your Mac. Everything else works here."
        ),
        desktop?.permissions && access === "denied" ? (
          <button
            className="pill line"
            onClick={() =>
              void desktop
                .permissions!.manage()
                .then(() => desktop.permissions!.state("full-access"))
                .then(setAccess)
                .catch(() => null)
            }
          >
            Change permission
          </button>
        ) : undefined,
      )}
      {row(
        !studio.demo,
        "Storage",
        studio.demo
          ? "You’re in the demo. Nothing here is saved."
          : "Your writing is kept in Claude’s private storage for this app. Only you can read it, and it’s the same on your Mac, the web and your phone. If this artifact is ever deleted, your writing goes with it, so download everything now and then.",
      )}
    </div>
  );
}
