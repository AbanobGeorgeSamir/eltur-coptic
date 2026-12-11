require('dotenv').config();

const mongoose = require('mongoose');
const { connectDB } = require('../config/db');
const User = require('../models/User');

const email = process.argv[2];

if (!email) {
    console.error('Usage: npm run make-admin -- user@example.com');
    process.exit(1);
}

const run = async () => {
    await connectDB();
    const normalizedEmail = email.trim().toLowerCase();
    const session = await mongoose.startSession();
    try {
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
        await session.endSession();
    }

    console.log('Admin access granted to ' + normalizedEmail);
};

run()
    .then(() => process.exit(0))
    .catch(() => {
        console.error('Administrator setup failed. Check the account and database configuration.');
        process.exit(1);
    });
