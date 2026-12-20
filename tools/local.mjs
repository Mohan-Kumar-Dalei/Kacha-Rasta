// The game on this computer: its own server, its own accounts, nothing on the internet.
process.env.KR_LOCAL = '1'; process.env.PORT ||= '8080'; await import('../server/index.js');
