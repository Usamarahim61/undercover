export function Topbar({
  page,
  onNavigate,
}: Readonly<{
  page: "claims" | "instructions";
  onNavigate: (page: "claims" | "instructions") => void;
}>) {
  return (
    <header className="topbar">
      <a aria-label="UnderCover home" className="brand" href="#claims">
        <span aria-hidden="true" className="brand-mark">
          UC
        </span>
        <span>
          <strong>UnderCover</strong>
          <small>Claims operations</small>
        </span>
      </a>
      <nav aria-label="Main navigation" className="main-nav">
        <button
          aria-current={page === "claims" ? "page" : undefined}
          className={page === "claims" ? "nav-button nav-active" : "nav-button"}
          onClick={() => {
            onNavigate("claims");
          }}
          type="button"
        >
          Claims
        </button>
        <button
          aria-current={page === "instructions" ? "page" : undefined}
          className={
            page === "instructions" ? "nav-button nav-active" : "nav-button"
          }
          onClick={() => {
            onNavigate("instructions");
          }}
          type="button"
        >
          Agent instructions
        </button>
      </nav>
    </header>
  );
}
