import os

# Prevent OpenBLAS from over-allocating thread arenas in memory-constrained containers (e.g. Render Free)
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("OMP_NUM_THREADS", "1")
