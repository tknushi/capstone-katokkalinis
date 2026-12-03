<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('reports', function (Blueprint $table) {
            if (!Schema::hasColumn('reports', 'category')) {
                $table->string('category', 100)->nullable()->after('title');
            }
            if (!Schema::hasColumn('reports', 'collection_route_id')) {
                $table->foreignId('collection_route_id')
                    ->nullable()
                    ->after('barangay_id')
                    ->constrained('collection_routes')
                    ->nullOnDelete();
            }
        });
    }

    public function down(): void
    {
        Schema::table('reports', function (Blueprint $table) {
            if (Schema::hasColumn('reports', 'collection_route_id')) {
                $table->dropConstrainedForeignId('collection_route_id');
            }
            if (Schema::hasColumn('reports', 'category')) {
                $table->dropColumn('category');
            }
        });
    }
};
