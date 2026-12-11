require('dotenv').config({ quiet: true });

const mongoose = require('mongoose');
const { connectDB } = require('../config/db');
const User = require('../models/User');
const { grades } = require('../config/grades');

const legacyAdminRolesByGrade = new Map([
    ['primary_1_3', 'admin_primary_1_3'],
    ['primary_4_6', 'admin_primary_4_6'],
    ['preparatory', 'admin_preparatory'],
    ['secondary', 'admin_secondary'],
    ['university', 'admin_university'],
    ['expatriates', 'admin_expatriates'],
]);

const legacyGlobalAdminRoleLabels = [
    'مسؤول الخدمة (الالهي)',
    'مسؤول الخدمة (الإلهي)',
    'مسؤول خدمة (أمين عام)',
];

const migrateLegacyGlobalAdminRoleLabels = async () => {
    const result = await User.collection.updateMany(
        { role: { $in: legacyGlobalAdminRoleLabels } },
        { $set: { role: 'admin' } },
    );
    return result.modifiedCount || 0;
};

const migrateGradeAdminRoles = async () => {
    const results = await Promise.all(grades.map(({ id, adminRole }) => User.collection.updateMany(
        { role: { $in: ['grade_admin', legacyAdminRolesByGrade.get(id)].filter(Boolean) }, grade: id },
        { $set: { role: adminRole } },
    )));
    return results.reduce((total, result) => total + (result.modifiedCount || 0), 0);
};

const run = async () => {
    await connectDB();
    const [gradeMigrated, globalMigrated] = await Promise.all([
        migrateGradeAdminRoles(),
        migrateLegacyGlobalAdminRoleLabels(),
    ]);
    console.log(`Admin role migration complete. Grade admins updated: ${gradeMigrated}; global admins updated: ${globalMigrated}.`);
    await mongoose.disconnect();
};

if (require.main === module) {
    run()
        .then(() => process.exit(0))
        .catch((error) => {
            console.error('Admin role migration failed:', error?.message || 'Unknown error');
            process.exit(1);
        });
}

module.exports = { migrateGradeAdminRoles, migrateLegacyGlobalAdminRoleLabels };
