require('dotenv').config();

const mongoose = require('mongoose');
const { connectDB } = require('../config/db');
const User = require('../models/User');

const email = process.argv[2];

if (!email) {
    console.error('Usage: npm run make-admin -- user@example.com');
    process.exitCode = 1;
} else {
    const run = async () => {
        await connectDB();
        const normalizedEmail = email.trim().toLowerCase();
        let session;
        try {
            session = await mongoose.startSession();
            await session.withTransaction(async () => {
                const user = await User.findOne({ email: normalizedEmail }).session(session);
                if (!user) {
                    throw new Error('User not found: ' + normalizedEmail);
                }

                if (user.role !== 'admin') {
                    const adminCount = await User.countDocuments({ role: 'admin', isActive: { $ne: false } }).session(session);
                    if (adminCount >= 4) throw new Error('Eltor Coptic supports a maximum of four administrators.');
                    user.role = 'admin';
                    user.grade = null;
                    user.meetingGroup = null;
                    user.assignedAdmin = null;
                    user.parentApprovedStudentIds = [];
                    user.sessionVersion = Number(user.sessionVersion || 0) + 1;
                    await user.save({ session });
                }
            });
        } finally {
            if (session) await session.endSession();
            await mongoose.disconnect().catch(() => {});
        }

        console.log('Admin access granted to ' + normalizedEmail);
    };

    run().catch(() => {
        console.error('Administrator setup failed. Check the account and database configuration.');
        process.exitCode = 1;
    });
}
