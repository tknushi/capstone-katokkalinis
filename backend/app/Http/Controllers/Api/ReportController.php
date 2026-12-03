<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\CollectionRoute;
use App\Models\Report;
use App\Support\SafeImageUpload;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

class ReportController extends Controller
{
    /*
    |--------------------------------------------------------------------------
    | GET ALL REPORTS
    |--------------------------------------------------------------------------
    */

    public function index(Request $request)
    {
        $query = Report::with([
            'user:id,name,email,avatar,role_avatars',
            'user.roles:id,name',
            'barangay:id,name',
            'collectionRoute:id,route_name,collection_date,start_time,barangay_id',
        ])->latest();

        /*
        |--------------------------------------------------------------------------
        | BARANGAY-LEVEL SCOPING (Limitation 3 & Scope C)
        |--------------------------------------------------------------------------
        | Barangay officials (role 'admin') may only view reports and backlogs for
        | their assigned barangay. Super Admin (CLENRO) retains citywide oversight.
        */
        $user = $request->user();
        $isStaff = false;
        if ($user) {
            $user->loadMissing('roles:id,name');
            $roleNames = $user->roles->pluck('name')->map(fn ($n) => strtolower((string) $n))->all();
            $isSuperAdmin = in_array('super_admin', $roleNames, true);
            $isBarangayScopedAdmin = in_array('admin', $roleNames, true) || in_array('barangay_admin', $roleNames, true);
            $isStaff = $isSuperAdmin || $isBarangayScopedAdmin || in_array('inspector', $roleNames, true) || in_array('driver', $roleNames, true);

            if ($isBarangayScopedAdmin && !$isSuperAdmin && $user->barangay_id) {
                $query->where('barangay_id', $user->barangay_id);
            } elseif (!$isStaff) {
                $query->where(function ($q) use ($user) {
                    $q->where('user_id', $user->id);
                    if ($user->barangay_id) {
                        $q->orWhere('barangay_id', $user->barangay_id);
                    }
                });
            }
        }

        /*
        |--------------------------------------------------------------------------
        | FILTER BY USER (My Reports)
        |--------------------------------------------------------------------------
        */
        if ($request->boolean('my_reports') && $request->user()) {
            $query->where('user_id', $request->user()->id);
        } elseif ($request->filled('user_id')) {
            $query->where('user_id', $request->user_id);
        }

        /*
        |--------------------------------------------------------------------------
        | FILTER BY STATUS
        |--------------------------------------------------------------------------
        */

        if ($request->filled('status') && $request->status !== 'all') {
            $query->where('status', $request->status);
        }

        /*
        |--------------------------------------------------------------------------
        | SEARCH
        |--------------------------------------------------------------------------
        */

        if ($request->filled('search')) {
            $search = $request->search;

            $query->where(function ($q) use ($search) {
                $q->where('title', 'like', "%{$search}%")
                    ->orWhere('description', 'like', "%{$search}%")
                    ->orWhere('location', 'like', "%{$search}%");
            });
        }

        $reports = $query->get();

        if (!$isStaff) {
            $reports->each(function ($rep) use ($user) {
                if ($rep->relationLoaded('user') && $rep->user && (!$user || $rep->user->id !== $user->id)) {
                    $rep->user->makeHidden(['email']);
                }
            });
        }

        return response()->json([
            'success' => true,
            'reports' => $reports,
        ]);
    }


    /*
    |--------------------------------------------------------------------------
    | STORE REPORT
    |--------------------------------------------------------------------------
    */

    public function store(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'title' => 'required|string|max:255',
            'category' => 'nullable|string|max:100',
            'description' => 'required|string',
            'location' => 'nullable|string|max:255',
            'collection_route_id' => 'nullable|integer|exists:collection_routes,id',
            'barangay_id' => 'required_without_all:barangay_name,collection_route_id|nullable|exists:barangays,id',
            'barangay_name' => 'required_without_all:barangay_id,collection_route_id|nullable|string|max:120',
            'latitude' => 'nullable|numeric',
            'longitude' => 'nullable|numeric',
            'image' => 'nullable',
            'photo' => 'nullable',
            'image_url' => 'nullable|string',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Please check the report information.',
                'errors' => $validator->errors(),
            ], 422);
        }

        // Prevent accidental duplicate submissions within 60 seconds
        $authUser = $request->user();
        $cleanTitle = trim((string) $request->input('title'));
        $cleanDesc = trim((string) $request->input('description'));
        $routeId = $request->filled('collection_route_id') ? (int) $request->input('collection_route_id') : null;

        if ($authUser) {
            $duplicateQuery = Report::where('user_id', $authUser->id)
                ->where('title', $cleanTitle)
                ->where('description', $cleanDesc)
                ->where('created_at', '>=', now()->subSeconds(60));
            if ($routeId !== null) {
                $duplicateQuery->where('collection_route_id', $routeId);
            }
            if ($duplicateQuery->exists()) {
                return response()->json([
                    'success' => false,
                    'message' => 'A duplicate report was already submitted recently. Please wait before submitting again.',
                ], 409);
            }
        }

        $imagePath = null;
        try {
            if ($request->hasFile('image')) {
                $imagePath = SafeImageUpload::storePrivateUploadedFile($request->file('image'), 'reports', 'report', 'image');
            } elseif ($request->hasFile('photo')) {
                $imagePath = SafeImageUpload::storePrivateUploadedFile($request->file('photo'), 'reports', 'report', 'photo');
            } else {
                $rawImage = $request->input('image') ?? $request->input('photo') ?? $request->input('image_url');
                if (is_string($rawImage) && trim($rawImage) !== '') {
                    if (str_starts_with(trim($rawImage), 'data:image/')) {
                        $imagePath = SafeImageUpload::storePrivateBase64Image($rawImage, 'reports', 'report', 'image');
                    } else {
                        $sanitizedUrl = SafeImageUpload::sanitizeImageUrl($rawImage);
                        if ($sanitizedUrl === null) {
                            return response()->json([
                                'success' => false,
                                'message' => 'Invalid report image URL.',
                                'errors' => ['image' => ['Image must be a valid JPEG/PNG/WEBP upload, base64 data URI, or HTTP(S) URL.']],
                            ], 422);
                        }
                        $imagePath = $sanitizedUrl;
                    }
                }
            }
        } catch (ValidationException $e) {
            return response()->json([
                'success' => false,
                'message' => collect($e->errors())->flatten()->first() ?: 'Invalid image upload.',
                'errors' => $e->errors(),
            ], 422);
        }

        $resolvedBarangayId = $request->barangay_id;
        if (!$resolvedBarangayId && $routeId) {
            $linkedRoute = CollectionRoute::find($routeId);
            if ($linkedRoute && $linkedRoute->barangay_id) {
                $resolvedBarangayId = $linkedRoute->barangay_id;
            }
        }
        if (!$resolvedBarangayId && $request->filled('barangay_name')) {
            $cleanBrgyName = preg_replace('/\s+/', ' ', trim((string) $request->input('barangay_name')));
            $existingBrgy = \App\Models\Barangay::whereRaw('LOWER(TRIM(name)) = ?', [mb_strtolower($cleanBrgyName)])->first();
            if ($existingBrgy) {
                $resolvedBarangayId = $existingBrgy->id;
            } else {
                $slug = strtoupper(\Illuminate\Support\Str::slug($cleanBrgyName, '-'));
                $baseCode = 'BRGY-' . substr($slug ?: 'CUSTOM', 0, 18);
                $code = $baseCode;
                $suffix = 2;
                while (\App\Models\Barangay::where('code', $code)->exists()) {
                    $code = "{$baseCode}-{$suffix}";
                    $suffix++;
                }
                $createdBrgy = \App\Models\Barangay::create([
                    'name' => $cleanBrgyName,
                    'code' => $code,
                    'city' => 'Cagayan de Oro City',
                    'latitude' => $request->filled('latitude') ? $request->input('latitude') : null,
                    'longitude' => $request->filled('longitude') ? $request->input('longitude') : null,
                    'description' => 'Expanded CDO Barangay',
                    'is_active' => true,
                ]);
                BarangayController::clearBarangayCaches();
                $resolvedBarangayId = $createdBrgy->id;
            }
        }

        $report = Report::create([
            'user_id' => $authUser ? $authUser->id : null,
            'barangay_id' => $resolvedBarangayId,
            'collection_route_id' => $routeId,
            'title' => $cleanTitle,
            'category' => $request->filled('category') ? trim((string) $request->input('category')) : null,
            'description' => $cleanDesc,
            'location' => $request->location,
            'latitude' => $request->latitude,
            'longitude' => $request->longitude,
            'image' => $imagePath,
            'status' => 'pending',
        ]);

        $report->load([
            'user:id,name,email,avatar',
            'user.roles:id,name',
            'barangay:id,name',
            'collectionRoute:id,route_name,collection_date,start_time,barangay_id',
        ]);

        ActivityLog::record(
            'report.created',
            "New report #{$report->id} ({$report->title}) submitted.",
            $report
        );

        return response()->json([
            'success' => true,
            'message' => 'Report submitted successfully.',
            'report' => $report,
        ], 201);
    }



    /*
    |--------------------------------------------------------------------------
    | GET SINGLE REPORT
    |--------------------------------------------------------------------------
    */

    public function show($id)
    {
        $report = Report::with([
            'user:id,name,email,avatar',
            'user.roles:id,name',
            'barangay:id,name',
            'collectionRoute:id,route_name,collection_date,start_time,barangay_id',
        ])->find($id);

        if (!$report) {
            return response()->json([
                'success' => false,
                'message' => 'Report not found.',
            ], 404);
        }

        return response()->json([
            'success' => true,
            'report' => $report,
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | STREAM AUTHORIZED REPORT EVIDENCE IMAGE
    |--------------------------------------------------------------------------
    | Serves privately stored report evidence images ONLY when authorized via:
    | 1) Valid short-lived cryptographic signed URL generated for an authenticated caller, OR
    | 2) Valid Sanctum Bearer token belonging to an Admin/Super Admin or the reporting user.
    |--------------------------------------------------------------------------
    */

    public function evidence(Request $request, $id)
    {
        $report = Report::find($id);
        if (!$report || !$report->image) {
            return response()->json([
                'success' => false,
                'message' => 'Evidence image not found.',
            ], 404);
        }

        $isSigned = $request->hasValidSignature();
        if (!$isSigned) {
            $user = auth('sanctum')->user();
            if (!$user) {
                return response()->json([
                    'success' => false,
                    'message' => 'Unauthenticated.',
                ], 401);
            }

            $roles = $user->roles()->pluck('name')->map(fn ($r) => strtolower((string) $r))->all();
            $isAdmin = count(array_intersect($roles, ['super_admin', 'admin', 'barangay_admin'])) > 0;
            $isOwner = (int) ($report->user_id ?? 0) === (int) $user->id;

            if (!$isAdmin && !$isOwner) {
                return response()->json([
                    'success' => false,
                    'message' => 'You are not authorized to view this report evidence.',
                ], 403);
            }
        }

        $rawPath = (string) $report->image;
        if (str_starts_with($rawPath, 'private:')) {
            $relPath = substr($rawPath, strlen('private:'));
            if (!Storage::disk('local')->exists($relPath)) {
                return response()->json([
                    'success' => false,
                    'message' => 'Evidence image file is missing from storage.',
                ], 404);
            }
            $mime = Storage::disk('local')->mimeType($relPath) ?: 'image/jpeg';
            return response(Storage::disk('local')->get($relPath), 200, [
                'Content-Type' => $mime,
                'Cache-Control' => 'private, max-age=300',
                'X-Content-Type-Options' => 'nosniff',
            ]);
        }

        if (str_starts_with($rawPath, '/storage/')) {
            $relPath = substr($rawPath, strlen('/storage/'));
            if (!Storage::disk('public')->exists($relPath)) {
                return response()->json([
                    'success' => false,
                    'message' => 'Evidence image file is missing from storage.',
                ], 404);
            }
            $mime = Storage::disk('public')->mimeType($relPath) ?: 'image/jpeg';
            return response(Storage::disk('public')->get($relPath), 200, [
                'Content-Type' => $mime,
                'Cache-Control' => 'private, max-age=300',
                'X-Content-Type-Options' => 'nosniff',
            ]);
        }

        return response()->json([
            'success' => false,
            'message' => 'Evidence image is not stored locally.',
        ], 404);
    }


    /*
    |--------------------------------------------------------------------------
    | UPDATE REPORT STATUS
    |--------------------------------------------------------------------------
    */

    public function updateStatus(Request $request, $id)
    {
        /*
        |--------------------------------------------------------------------------
        | LIMITATION 3 ENFORCEMENT
        |--------------------------------------------------------------------------
        | Barangay-level access is READ-ONLY for reports. Barangay officials cannot
        | resolve or reply to complaints; authority belongs exclusively to CLENRO.
        */
        $user = $request->user();
        if (!$user || !$user->roles()->where('name', 'super_admin')->exists()) {
            return response()->json([
                'success' => false,
                'message' => 'Unauthorized. Barangay-level access is read-only for reports. Status resolution and replies belong exclusively to CLENRO (Super Admin).',
            ], 403);
        }

        $validator = Validator::make($request->all(), [
            'status' => 'required|in:pending,reviewed,resolved,rejected',
            'admin_notes' => 'nullable|string',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid report information.',
                'errors' => $validator->errors(),
            ], 422);
        }

        $report = Report::find($id);

        if (!$report) {
            return response()->json([
                'success' => false,
                'message' => 'Report not found.',
            ], 404);
        }

        $report->status = $request->status;

        if ($request->has('admin_notes')) {
            $report->admin_notes = $request->admin_notes;
        }

        $report->save();

        $report->load([
            'user:id,name,email',
            'barangay:id,name',
        ]);

        ActivityLog::record(
            'report.status_updated',
            "Set report #{$report->id} ({$report->title}) status to {$report->status}.",
            $report
        );

        return response()->json([
            'success' => true,
            'message' => 'Report updated successfully.',
            'report' => $report,
        ]);
    }


    /*
    |--------------------------------------------------------------------------
    | DELETE REPORT
    |--------------------------------------------------------------------------
    */

    public function destroy($id)
    {
        $user = request()->user();
        if (!$user || !$user->roles()->where('name', 'super_admin')->exists()) {
            return response()->json([
                'success' => false,
                'message' => 'Unauthorized. Only CLENRO (Super Admin) may delete reports.',
            ], 403);
        }

        $report = Report::find($id);

        if (!$report) {
            return response()->json([
                'success' => false,
                'message' => 'Report not found.',
            ], 404);
        }

        $title = $report->title;
        $report->delete();

        ActivityLog::record(
            'report.deleted',
            "Deleted report {$title}."
        );

        return response()->json([
            'success' => true,
            'message' => 'Report deleted successfully.',
        ]);
    }
}

