// Legacy modes keep their original rules and save namespaces.
const version = new URLSearchParams(location.search).get("version");
if (version === "2") await import("./v2-entry");
else if (version === "4") await import("./idlearmy/main");
else await import("./expedition/main");
