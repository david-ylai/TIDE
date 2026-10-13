// V2 remains isolated with its original rules and save namespace.
if (new URLSearchParams(location.search).get("version") === "2") await import("./v2-entry");
else await import("./expedition/main");
