function r(e){return!e.stdinTTY||!e.stdoutTTY||e.env?.BOTS_BOARD_LINK_PLAIN==="1"||!Number.isFinite(e.columns)||!Number.isFinite(e.rows)?!0:e.columns<40||e.rows<10}export{r as a};
