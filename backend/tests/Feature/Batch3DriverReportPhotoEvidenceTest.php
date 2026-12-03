<?php

namespace Tests\Feature;

use App\Models\Barangay;
use App\Models\CollectionRoute;
use App\Models\Report;
use App\Models\Role;
use App\Models\Truck;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class Batch3DriverReportPhotoEvidenceTest extends TestCase
{
    use RefreshDatabase;

    private User $superAdmin;
    private User $driver;
    private User $otherDriver;
    private Barangay $barangay;
    private CollectionRoute $route;

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('local');
        Storage::fake('public');

        $saRole = Role::firstOrCreate(['name' => 'super_admin']);
        $driverRole = Role::firstOrCreate(['name' => 'driver']);

        $this->superAdmin = User::factory()->create([
            'name' => 'CLENRO Super Admin',
            'email' => 'sa.batch3@katokkalinis.com',
            'password' => Hash::make('SuperAdmin@123'),
        ]);
        $this->superAdmin->roles()->sync([$saRole->id]);

        $this->driver = User::factory()->create([
            'name' => 'John Driver',
            'email' => 'driver.batch3@katokkalinis.com',
            'password' => Hash::make('Driver@123'),
        ]);
        $this->driver->roles()->sync([$driverRole->id]);

        $this->otherDriver = User::factory()->create([
            'name' => 'Other Driver',
            'email' => 'other.batch3@katokkalinis.com',
            'password' => Hash::make('Driver@123'),
        ]);
        $this->otherDriver->roles()->sync([$driverRole->id]);

        $this->barangay = Barangay::create([
            'name' => 'Barangay 1',
            'zone' => 'Zone 1',
            'latitude' => 8.4822,
            'longitude' => 124.6472,
            'is_active' => true,
        ]);

        $truck = Truck::create([
            'truck_number' => 'TRK-B3',
            'plate_number' => 'KAL-901',
            'truck_type' => 'Rear-Loader Compactor',
            'capacity' => '6.5 MT',
            'capacity_tons' => 6.5,
            'status' => 'on_route',
            'driver_id' => $this->driver->id,
        ]);

        $this->route = CollectionRoute::create([
            'route_name' => 'Barangay 1 Morning Run',
            'barangay_id' => $this->barangay->id,
            'truck_id' => $truck->id,
            'assigned_personnel_id' => $this->driver->id,
            'collection_date' => now()->toDateString(),
            'start_time' => '08:00',
            'status' => 'ongoing',
            'collection_stops' => [
                ['stop_order' => 1, 'name' => 'Purok 1', 'status' => 'pending'],
            ],
        ]);
    }

    private function createValidJpegUpload(string $name = 'evidence.jpg'): UploadedFile
    {
        // Minimal valid 1x1 JPEG binary (works without GD extension)
        $jpegBytes = base64_decode(
            '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////' .
            '2wBDAf//////////////////////////////////////////////////////////////////////////////////////' .
            'wgARCAABAAEDASIAAREBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwA/gH//2Q=='
        );
        // Fallback to valid 1x1 PNG if JPEG decode fails on any PHP build
        if (@getimagesizefromstring($jpegBytes) === false) {
            $pngBytes = base64_decode(
                'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
            );
            return UploadedFile::fake()->createWithContent(str_replace('.jpg', '.png', $name), $pngBytes);
        }
        return UploadedFile::fake()->createWithContent($name, $jpegBytes);
    }

    public function test_driver_submits_report_with_real_photo_evidence_and_super_admin_views_authorized_image(): void
    {
        Sanctum::actingAs($this->driver);

        $photo = $this->createValidJpegUpload('blocked_road.png');

        $res = $this->post('/api/reports', [
            'title' => 'Driver Issue: Blocked Road',
            'category' => 'Blocked Road',
            'description' => 'Fallen tree blocking entry to Purok 3.',
            'collection_route_id' => $this->route->id,
            'location' => 'Barangay 1 — Purok 3',
            'image' => $photo,
        ], ['Accept' => 'application/json']);

        $res->assertCreated()
            ->assertJsonPath('success', true)
            ->assertJsonPath('report.user.name', 'John Driver')
            ->assertJsonPath('report.category', 'Blocked Road')
            ->assertJsonPath('report.collection_route_id', $this->route->id)
            ->assertJsonPath('report.barangay_id', $this->barangay->id)
            ->assertJsonPath('report.status', 'pending');

        $reportId = (int) $res->json('report.id');
        $savedReport = Report::findOrFail($reportId);

        // Stored in private local storage (NOT publicly exposed in public disk)
        $this->assertStringStartsWith('private:reports/', (string) $savedReport->image);
        $relPath = substr((string) $savedReport->image, strlen('private:'));
        Storage::disk('local')->assertExists($relPath);
        Storage::disk('public')->assertMissing($relPath);

        // Super Admin retrieves report with driver identity, route, category, and signed evidence URL
        Sanctum::actingAs($this->superAdmin);
        $listRes = $this->getJson('/api/reports')->assertOk();
        $found = collect($listRes->json('reports'))->firstWhere('id', $reportId);
        $this->assertNotNull($found);
        $this->assertSame('John Driver', $found['user']['name']);
        $this->assertSame('Blocked Road', $found['category']);
        $this->assertSame($this->route->id, $found['collection_route_id']);
        $this->assertNotEmpty($found['image_url']);

        // Super Admin opens the actual evidence image via authorized Sanctum endpoint
        $imgRes = $this->get("/api/reports/{$reportId}/evidence");
        $imgRes->assertOk();
        $this->assertStringStartsWith('image/', (string) $imgRes->headers->get('Content-Type'));

        // Super Admin opens the actual evidence image via temporary signed URL (as used by browser <img>)
        $this->app['auth']->forgetGuards();
        $signedPath = parse_url($found['image_url'], PHP_URL_PATH) . '?' . parse_url($found['image_url'], PHP_URL_QUERY);
        $this->get($signedPath)->assertOk();

        // Security: Unauthenticated request without valid signature -> 401
        $this->app['auth']->forgetGuards();
        $this->getJson("/api/reports/{$reportId}/evidence")->assertStatus(401);

        // Security: Tampered signature -> 401
        $this->getJson($signedPath . 'tampered')->assertStatus(401);

        // Security: Unrelated driver cannot view another driver's private report evidence -> 403
        Sanctum::actingAs($this->otherDriver);
        $this->getJson("/api/reports/{$reportId}/evidence")->assertStatus(403);
    }

    public function test_driver_can_submit_report_without_photo_and_duplicate_submission_is_blocked(): void
    {
        Sanctum::actingAs($this->driver);

        $payload = [
            'title' => 'Driver Issue: Vehicle Breakdown',
            'category' => 'Vehicle Breakdown',
            'description' => 'Hydraulic compactor arm stopped responding.',
            'collection_route_id' => $this->route->id,
            'location' => 'Barangay 1',
        ];

        $first = $this->postJson('/api/reports', $payload)
            ->assertCreated()
            ->assertJsonPath('report.image', null)
            ->assertJsonPath('report.image_url', null);

        $this->assertNotNull($first->json('report.id'));

        // Duplicate submission within 60 seconds -> 409 Conflict
        $this->postJson('/api/reports', $payload)->assertStatus(409);
        $this->assertSame(1, Report::where('user_id', $this->driver->id)->count());
    }

    public function test_invalid_file_format_and_oversized_image_are_rejected(): void
    {
        Sanctum::actingAs($this->driver);

        // 1. Invalid file format (plain text file)
        $txtFile = UploadedFile::fake()->createWithContent('not_an_image.txt', 'hello world plain text');
        $this->post('/api/reports', [
            'title' => 'Driver Issue: Safety Hazard',
            'category' => 'Safety Hazard',
            'description' => 'Invalid attachment test.',
            'collection_route_id' => $this->route->id,
            'image' => $txtFile,
        ], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonPath('success', false);

        // 2. Oversized image (> 5 MB)
        $oversizedPng = UploadedFile::fake()->createWithContent(
            'huge.png',
            str_repeat('A', 5 * 1024 * 1024 + 2048)
        );
        $this->post('/api/reports', [
            'title' => 'Driver Issue: Overflowing Waste',
            'category' => 'Overflowing Waste',
            'description' => 'Oversized photo test.',
            'collection_route_id' => $this->route->id,
            'image' => $oversizedPng,
        ], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonPath('success', false);

        $this->assertSame(0, Report::count());
    }
}
