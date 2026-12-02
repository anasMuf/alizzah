// Aturan Conventional Commits untuk repo Alizzah.
// Divalidasi otomatis oleh hook lefthook `commit-msg`.
export default {
	extends: ["@commitlint/config-conventional"],
	rules: {
		// Tipe standar + `hotfix` untuk perbaikan darurat produksi.
		"type-enum": [
			2,
			"always",
			[
				"build",
				"chore",
				"ci",
				"docs",
				"feat",
				"fix",
				"hotfix",
				"perf",
				"refactor",
				"revert",
				"style",
				"test",
			],
		],
		// Subjek ditulis Bahasa Indonesia; jangan paksa kapitalisasi tertentu.
		"subject-case": [0],
		"header-max-length": [2, "always", 100],
	},
};
