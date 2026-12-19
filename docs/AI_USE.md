# AI assistance during development

The team used an AI assistant to compare the Lab 9 and course project
snapshots, group existing changes into patches and investigate deployment
logs. For this integration the assistant applied the shared video and
WebSocket patches, connected the catalog assistant, prepared CI and
documentation, and checked the changes with Git and Ruff.

The application's own assistant runs on the API server. Automated checks
use deterministic mock responses. Live mode sends queries and relevant
catalog data to the configured provider. API credentials belong in the
server environment and are excluded from version control.

For the final handoff, an assistant compared the team branch with the
existing project snapshot, prepared the remaining feature and design
patches, and updated the demo instructions for the local sample data.
