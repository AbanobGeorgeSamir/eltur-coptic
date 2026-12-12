const { del: deleteBlob } = require('@vercel/blob');
const Attendance = require('../models/Attendance');
const Confession = require('../models/Confession');
const Task = require('../models/Task');
const PrayerChecklist = require('../models/PrayerChecklist');
const QuizAttempt = require('../models/QuizAttempt');
const TripRegistration = require('../models/TripRegistration');
const MinistryPost = require('../models/MinistryPost');
const PhotoAsset = require('../models/PhotoAsset');
const User = require('../models/User');
const { isGradeAdminRole } = require('../config/grades');

const cleanupCascadeBlobs = async (blobUrls = [], deleteBlobFn = deleteBlob) => {
    if (!Array.isArray(blobUrls) || !blobUrls.length) return [];
    const results = await Promise.allSettled(blobUrls.map((url) => deleteBlobFn(url)));
    results.forEach((result, index) => {
        if (result.status === 'rejected') {
            console.error('Cascade blob deletion failed:', {
                blobUrl: blobUrls[index],
                name: result.reason?.name || 'Error',
                message: result.reason?.message || String(result.reason || 'Unknown error'),
            });
        }
    });
    return results;
};

const deleteUserCascade = async (userId, role, session = null) => {
    if (role === 'admin' || isGradeAdminRole(role)) {
        throw new Error('Administrator accounts cannot be cascade-deleted.');
    }
    const opts = session ? { session } : {};
    if (role === 'student') {
        await Attendance.deleteMany({ student: userId }, opts);
        await Confession.deleteMany({ student: userId }, opts);
        await Task.deleteMany({ student: userId }, opts);
        await Task.updateMany(
            { assignToGroup: true, 'completions.student': userId },
            { $pull: { completions: { student: userId } } },
            opts,
        );
        await PrayerChecklist.deleteMany({ student: userId }, opts);
        await QuizAttempt.deleteMany({ student: userId }, opts);
        await TripRegistration.deleteMany({ student: userId }, opts);
        await MinistryPost.updateMany({ assignedStudents: userId }, { $pull: { assignedStudents: userId } }, opts);
        await User.updateMany({ parentApprovedStudentIds: userId }, { $pull: { parentApprovedStudentIds: userId } }, opts);
    } else if (role === 'parent') {
        await TripRegistration.deleteMany({ student: userId }, opts);
    }

    const ownedAssetsQuery = PhotoAsset.find({ owner: userId }).select('blobUrl');
    const ownedAssets = session
        ? await ownedAssetsQuery.session(session).lean()
        : await ownedAssetsQuery.lean();
    const blobUrls = (ownedAssets || []).map((asset) => asset.blobUrl).filter(Boolean);
    if (ownedAssets && ownedAssets.length) {
        await PhotoAsset.deleteMany({ owner: userId }, opts);
    }

    await User.deleteOne({ _id: userId }, opts);
    return { blobUrls };
};

module.exports = { deleteUserCascade, cleanupCascadeBlobs };
