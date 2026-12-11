import JSZip from 'jszip';

const SAMPLE_FILES: Record<string, string> = {
  'composer.json': `{
  "name": "acme/laravel-commerce-api",
  "type": "project",
  "description": "Laravel Commerce Order & Inventory Backend",
  "require": {
    "php": "^8.1",
    "laravel/framework": "^10.10",
    "guzzlehttp/guzzle": "^7.2"
  },
  "require-dev": {
    "fakerphp/faker": "^1.9.1",
    "laravel/pint": "^1.0",
    "phpunit/phpunit": "^10.1"
  },
  "autoload": {
    "psr-4": {
      "App\\\\": "app/",
      "Database\\\\Factories\\\\": "database/factories/",
      "Database\\\\Seeders\\\\": "database/seeders/"
    }
  }
}
`,
  '.env.example': `APP_NAME="Acme Commerce"
APP_ENV=production
APP_KEY=
APP_DEBUG=true
APP_URL=http://localhost

DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=commerce
DB_USERNAME=root
DB_PASSWORD=
`,
  'routes/web.php': `<?php

use Illuminate\\Support\\Facades\\Route;

Route::get('/', function () {
    return view('welcome');
});
`,
  'routes/api.php': `<?php

use App\\Http\\Controllers\\OrderController;
use App\\Http\\Controllers\\ProductController;
use Illuminate\\Support\\Facades\\Route;

Route::get('/orders', [OrderController::class, 'index']);
Route::post('/orders', [OrderController::class, 'store']);
Route::get('/orders/{id}', [OrderController::class, 'show']);

Route::get('/products', [ProductController::class, 'index']);
Route::post('/products', [ProductController::class, 'store']);
`,
  'app/Models/User.php': `<?php

namespace App\\Models;

use Illuminate\\Database\\Eloquent\\Factories\\HasFactory;
use Illuminate\\Foundation\\Auth\\User as Authenticatable;
use Illuminate\\Notifications\\Notifiable;

class User extends Authenticatable
{
    use HasFactory, Notifiable;

    protected $fillable = [
        'name',
        'email',
        'password',
    ];

    protected $hidden = [
        'password',
        'remember_token',
    ];

    protected $casts = [
        'email_verified_at' => 'datetime',
        'password' => 'hashed',
    ];

    public function orders()
    {
        return $this->hasMany(Order::class);
    }
}
`,
  'app/Models/Order.php': `<?php

namespace App\\Models;

use Illuminate\\Database\\Eloquent\\Factories\\HasFactory;
use Illuminate\\Database\\Eloquent\\Model;

class Order extends Model
{
    use HasFactory;

    protected $guarded = [];

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function items()
    {
        return $this->hasMany(OrderItem::class);
    }
}
`,
  'app/Models/Product.php': `<?php

namespace App\\Models;

use Illuminate\\Database\\Eloquent\\Factories\\HasFactory;
use Illuminate\\Database\\Eloquent\\Model;

class Product extends Model
{
    use HasFactory;

    protected $fillable = [
        'sku',
        'name',
        'price_cents',
        'stock_quantity',
    ];
}
`,
  'app/Http/Controllers/OrderController.php': `<?php

namespace App\\Http\\Controllers;

use App\\Models\\Order;
use Illuminate\\Http\\JsonResponse;
use Illuminate\\Http\\Request;
use Illuminate\\Support\\Facades\\DB;

class OrderController extends Controller
{
    public function index(): JsonResponse
    {
        $orders = Order::all();

        return response()->json($orders);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'user_id' => 'required|integer|exists:users,id',
            'total_cents' => 'required|integer|min:100',
            'currency' => 'required|string|size:3',
        ]);

        $order = Order::create([
            'user_id' => $validated['user_id'],
            'total_cents' => $validated['total_cents'],
            'currency' => strtoupper($validated['currency']),
            'status' => 'pending',
        ]);

        return response()->json($order, 201);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $statusFilter = $request->query('status', 'pending');
        $rows = DB::select("SELECT * FROM orders WHERE id = $id AND status = '$statusFilter'");

        return response()->json($rows);
    }
}
`,
  'app/Http/Controllers/ProductController.php': `<?php

namespace App\\Http\\Controllers;

use App\\Models\\Product;
use Illuminate\\Http\\JsonResponse;
use Illuminate\\Http\\Request;

class ProductController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json(Product::all());
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'sku' => 'required|string|unique:products,sku',
            'name' => 'required|string|max:255',
            'price_cents' => 'required|integer|min:0',
            'stock_quantity' => 'required|integer|min:0',
        ]);

        $product = Product::create($data);

        return response()->json($product, 201);
    }
}
`,
  'database/migrations/2025_01_10_000001_create_orders_table.php': `<?php

use Illuminate\\Database\\Migrations\\Migration;
use Illuminate\\Database\\Schema\\Blueprint;
use Illuminate\\Support\\Facades\\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('total_cents');
            $table->string('currency', 3)->default('USD');
            $table->string('status')->default('pending');
            $table->timestamps();
        });
    }
};
`,
  'resources/views/welcome.blade.php': `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Acme Commerce API</title>
</head>
<body>
    <h1>Acme Commerce Laravel API</h1>
    <p>Endpoints available at /api/orders and /api/products.</p>
</body>
</html>
`,
};

export async function createSampleLaravelZipBytes(): Promise<Uint8Array> {
  const zip = new JSZip();
  const root = zip.folder('acme-laravel-commerce');
  if (root) {
    for (const [path, content] of Object.entries(SAMPLE_FILES)) {
      root.file(path, content);
    }
  }
  return zip.generateAsync({ type: 'uint8array' });
}
