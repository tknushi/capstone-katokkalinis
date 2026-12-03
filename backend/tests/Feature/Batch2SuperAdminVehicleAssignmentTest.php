<?php

namespace Tests\Feature;

use App\Models\Barangay;
use App\Models\Role;
use App\Models\Truck;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class Batch2SuperAdminVehicleAssignmentTest extends TestCase
{
    use RefreshDatabase;

    public function test_super_admin_controls_all_driver_vehicle_assignments_and_isolation(): void
    {
        $superAdminRole = Role::firstOrCreate(['name' => 'super_admin']);
        $driverRole = Role::firstOrCreate(['name' => 'driver']);

        $superAdmin = User::factory()->create([
            'name' => 'CLENRO Super Admin',
            'email' => 'sa.batch2@katokkalinis.com',
            'password' => Hash::make('SuperAdmin@123'),
        ]);
        $superAdmin->roles()->sync([$superAdminRole->id]);

        $driverA = User::factory()->create([
            'name' => 'Driver A',
            'email' => 'drivera@katokkalinis.com',
            'password' => Hash::make('Driver@123'),
        ]);
        $driverA->roles()->sync([$driverRole->id]);

        $driverB = User::factory()->create([
            'name' => 'Driver B',
            'email' => 'driverb@katokkalinis.com',
            'password' => Hash::make('Driver@123'),
        ]);
        $driverB->roles()->sync([$driverRole->id]);

        $unassignedDriver = User::factory()->create([
            'name' => 'Unassigned Driver',
            'email' => 'unassigned@katokkalinis.com',
            'password' => Hash::make('Driver@123'),
        ]);
        $unassignedDriver->roles()->sync([$driverRole->id]);

        $brgy = Barangay::create([
            'name' => 'Barangay 1',
            'zone' => 'Zone 1',
            'latitude' => 8.4822,
            'longitude' => 124.6472,
            'is_active' => true,
        ]);

        $truck1 = Truck::create([
            'truck_number' => 'TRK-A1',
            'plate_number' => 'KAL-501',
            'truck_type' => 'Rear-Loader Compactor',
            'capacity' => '12 m³ (6.5 MT)',
            'capacity_tons' => 6.50,
            'current_load_tons' => 0.00,
            'status' => 'available',
            'driver_id' => null,
        ]);

        $truck2 = Truck::create([
            'truck_number' => 'TRK-B2',
            'plate_number' => 'KAL-502',
            'truck_type' => 'Dump Truck',
            'capacity' => '10 m³ (5.0 MT)',
            'capacity_tons' => 5.00,
            'current_load_tons' => 0.00,
            'status' => 'available',
            'driver_id' => $driverB->id,
        ]);

        $truck3 = Truck::create([
            'truck_number' => 'TRK-C3',
            'plate_number' => 'KAL-503',
            'truck_type' => 'Mini Dump Truck',
            'capacity' => '4 m³ (3.0 MT)',
            'capacity_tons' => 3.00,
            'current_load_tons' => 0.00,
            'status' => 'available',
            'driver_id' => null,
        ]);

        // 1. Super Admin assigns Truck 1 to Driver A and creates an assigned route
        Sanctum::actingAs($superAdmin);
        $this->putJson("/api/trucks/{$truck1->id}", [
            'driver_id' => $driverA->id,
        ])->assertOk();

        $this->postJson('/api/collection-routes', [
            'barangay_id' => $brgy->id,
            'collection_date' => now()->addDay()->toDateString(),
            'start_time' => '07:00',
            'collection_stops' => [['name' => 'Barangay 1']],
            'truck_id' => $truck1->id,
            'assigned_personnel_id' => $driverA->id,
            'distance_km' => 10.5,
            'estimated_duration_minutes' => 60,
            'status' => 'scheduled',
        ])->assertCreated();

        // 2. Driver A logs in via real /api/login
        $this->app['auth']->forgetGuards();
        $loginRes = $this->postJson('/api/login', [
            'email' => 'drivera@katokkalinis.com',
            'password' => 'Driver@123',
        ])->assertOk();
        $driverAToken = $loginRes->json('token');
        $this->assertNotEmpty($driverAToken);
        $driverAHeaders = ['Authorization' => "Bearer {$driverAToken}"];

        // 3. Driver A sees ONLY their Super Admin-assigned truck with full DB metadata
        $statusA = $this->withHeaders($driverAHeaders)
            ->getJson('/api/driver/status')
            ->assertOk()
            ->assertJsonPath('my_truck.truck_id', $truck1->id)
            ->assertJsonPath('my_truck.truck_number', 'TRK-A1')
            ->assertJsonPath('my_truck.truck_type', 'Rear-Loader Compactor')
            ->assertJsonPath('my_truck.plate_number', 'KAL-501')
            ->assertJsonPath('my_truck.max_capacity_tons', 6.5)
            ->assertJsonPath('my_truck.operating_status', 'available');
        $this->assertCount(1, $statusA->json('drivers'));

        // Driver A sees their assigned route via /api/driver/schedules
        $this->withHeaders($driverAHeaders)
            ->getJson('/api/driver/schedules')
            ->assertOk()
            ->assertJsonPath('schedules.0.assigned_vehicle.truck_number', 'TRK-A1');

        // 4. Driver A CANNOT select another truck or browse available fleet vehicles
        $this->withHeaders($driverAHeaders)->getJson('/api/driver/vehicles')->assertStatus(404);
        $this->withHeaders($driverAHeaders)->postJson('/api/driver/select-vehicle', ['truck_id' => $truck3->id])->assertStatus(404);

        // Driver A CANNOT access Driver B's vehicle or unassigned Truck 3 via /api/trucks/{id}
        $this->withHeaders($driverAHeaders)->getJson("/api/trucks/{$truck2->id}")->assertStatus(403);
        $this->withHeaders($driverAHeaders)->getJson("/api/trucks/{$truck3->id}")->assertStatus(403);

        // Driver A's GET /api/trucks only returns their own assigned truck
        $trucksListA = $this->withHeaders($driverAHeaders)->getJson('/api/trucks')->assertOk();
        $this->assertEquals([$truck1->id], collect($trucksListA->json('trucks'))->pluck('id')->all());

        // 5. Driver A CANNOT change their assignment or modify max capacity_tons
        $this->withHeaders($driverAHeaders)->putJson("/api/trucks/{$truck1->id}", [
            'driver_id' => null,
            'capacity_tons' => 99.0,
        ])->assertStatus(403);
        $this->withHeaders($driverAHeaders)->putJson("/api/trucks/{$truck3->id}", [
            'driver_id' => $driverA->id,
        ])->assertStatus(403);
        $this->assertDatabaseHas('trucks', [
            'id' => $truck1->id,
            'driver_id' => $driverA->id,
            'capacity_tons' => 6.50,
        ]);

        // 6. Super Admin changes Driver A's assignment from Truck 1 to Truck 3 and updates Truck 3 capacity
        Sanctum::actingAs($superAdmin);
        $this->putJson("/api/trucks/{$truck1->id}", ['driver_id' => null])->assertOk();
        $this->putJson("/api/trucks/{$truck3->id}", [
            'driver_id' => $driverA->id,
            'capacity_tons' => 3.50,
        ])->assertOk();

        // 7. Driver A immediately sees the updated Super Admin assignment (Truck 3, 3.5 MT)
        $this->app['auth']->forgetGuards();
        $updatedStatusA = $this->withHeaders($driverAHeaders)
            ->getJson('/api/driver/status')
            ->assertOk()
            ->assertJsonPath('my_truck.truck_id', $truck3->id)
            ->assertJsonPath('my_truck.truck_number', 'TRK-C3')
            ->assertJsonPath('my_truck.plate_number', 'KAL-503')
            ->assertJsonPath('my_truck.max_capacity_tons', 3.5);
        $this->assertCount(1, $updatedStatusA->json('drivers'));

        // Super Admin removes Driver A's truck assignment completely -> Driver A sees null
        Sanctum::actingAs($superAdmin);
        $this->putJson("/api/trucks/{$truck3->id}", ['driver_id' => null])->assertOk();
        $this->app['auth']->forgetGuards();
        $this->withHeaders($driverAHeaders)
            ->getJson('/api/driver/status')
            ->assertOk()
            ->assertJsonPath('my_truck', null)
            ->assertJsonCount(0, 'drivers');

        // 8. Unassigned Driver logs in and sees proper empty state (my_truck = null, zero other trucks leaked)
        $unassignedLogin = $this->postJson('/api/login', [
            'email' => 'unassigned@katokkalinis.com',
            'password' => 'Driver@123',
        ])->assertOk();
        $unassignedHeaders = ['Authorization' => 'Bearer ' . $unassignedLogin->json('token')];

        $this->withHeaders($unassignedHeaders)
            ->getJson('/api/driver/status')
            ->assertOk()
            ->assertJsonPath('my_truck', null)
            ->assertJsonCount(0, 'drivers');
        $this->withHeaders($unassignedHeaders)
            ->getJson('/api/trucks')
            ->assertOk()
            ->assertJsonCount(0, 'trucks');
    }
}
