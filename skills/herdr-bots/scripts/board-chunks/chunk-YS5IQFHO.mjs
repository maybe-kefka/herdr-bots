function u(r){return!r.stdinTTY||!r.stdoutTTY||r.env?.BOTS_BOARD_LINK_PLAIN==="1"||!Number.isFinite(r.columns)||!Number.isFinite(r.rows)?!0:r.columns<40||r.rows<10}export{u as a};
